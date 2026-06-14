"""AI产品逆向工程拆解引擎 — 按照 AIPM-Skills-main/ai-product-teardown 规范实现。

六层拆解框架: 市场→商业→用户→技术→模型→基础→汇总
核心理念: 教练而非百科——引导用户自己拆，而非给答案。

与洞察矿工/PRD写作者不同，这是一个交互式教练技能：
- LLM 担任拆解教练，引导用户逐层深入
- 支持 Web 搜索获取市场/商业/模型层真实数据
- 每完成一层自动保存文档到 teardown 分类
- 生成的文件出现在文件管理面板中
"""
from __future__ import annotations
import json
import os
from datetime import datetime
from app.skills.base import SkillDefinition
from app.prompts.product_teardown import (
    PRODUCT_TEARDOWN_SYSTEM_PROMPT,
    OVERVIEW_TEMPLATE,
    LAYER_TEMPLATES,
    SEARCH_QUERIES,
    build_teardown_context,
)
from app.tools.web_scraper import get_scraper


# ── State persistence ──────────────────────────────────────

def _state_path(session_id: str) -> str:
    from app.config import get_settings
    s = get_settings()
    d = os.path.join(s.artifact_path, session_id)
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, "_teardown_state.json")


def _load_state(session_id: str) -> dict:
    path = _state_path(session_id)
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {
        "product_name": "",
        "product_url": "",
        "purpose": "",
        "scope": "全产品",
        "current_layer": "init",
        "completed_layers": [],
        "skipped_layers": [],
        "searched_layers": [],
        "info_gaps": [],
        "full_transcript": "",       # Complete conversation record — all turns, always saved
        "layer_findings": {},        # layer_key → one-line summary for overview table
        "started_at": datetime.now().isoformat(),
    }


def _save_state(session_id: str, state: dict):
    path = _state_path(session_id)
    try:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(state, f, ensure_ascii=False, default=str)
    except Exception:
        pass


# ── Document saving ────────────────────────────────────────

def _save_teardown_doc(
    session_id: str,
    product_name: str,
    layer_key: str,
    content: str,
) -> str | None:
    """Save a teardown layer document and return the relative path."""
    from app.config import get_settings
    settings = get_settings()

    layer_info = LAYER_TEMPLATES.get(layer_key, {"filename": f"{layer_key}.md"})
    filename = layer_info["filename"]

    safe_name = product_name.replace("/", "_").replace("\\", "_")[:40]
    full_filename = f"{safe_name}_{filename}"

    # Save to category directory
    cat_dir = os.path.join(settings.artifact_path, "teardown")
    os.makedirs(cat_dir, exist_ok=True)

    # If a file with this layer already exists, update it
    cat_path = os.path.join(cat_dir, full_filename)
    with open(cat_path, "w", encoding="utf-8") as f:
        f.write(content)

    # Also save to session directory
    session_dir = os.path.join(settings.artifact_path, session_id, "teardown")
    os.makedirs(session_dir, exist_ok=True)
    session_path = os.path.join(session_dir, full_filename)
    with open(session_path, "w", encoding="utf-8") as f:
        f.write(content)

    return f"teardown/{full_filename}"


def _save_overview(session_id: str, state: dict) -> str | None:
    """Generate and save the overview document."""
    from app.config import get_settings
    settings = get_settings()

    product_name = state.get("product_name", "未知产品")
    safe_name = product_name.replace("/", "_").replace("\\", "_")[:40]

    # Build progress table
    layers_order = [
        ("market", "市场层"),
        ("business", "商业层"),
        ("user", "用户层"),
        ("tech", "技术层"),
        ("model", "模型层"),
        ("foundation", "基础层"),
    ]

    progress_rows = []
    for key, name in layers_order:
        if key in state.get("completed_layers", []):
            status_icon = "✅已完成"
        elif key in state.get("skipped_layers", []):
            status_icon = "⏭️已跳过"
        else:
            status_icon = "⬜ 未开始"
        finding = state.get("layer_findings", {}).get(key, "-")
        progress_rows.append(f"| {name} | {status_icon} | {finding} |")

    # Build info gaps list
    gaps = state.get("info_gaps", [])
    gaps_text = "\n".join(f"- [ ] {g}" for g in gaps) if gaps else "- [ ] 暂无"

    overview_content = f"""# {product_name} 逆向工程拆解

## 拆解目标
- **产品**：{product_name}
- **官网**：{state.get("product_url", "")}
- **目的**：{state.get("purpose", "")}
- **范围**：{state.get("scope", "全产品")}
- **发起时间**：{state.get("started_at", datetime.now().isoformat())}

## 产品概况
{state.get("product_summary", "待补充")}

## 六层拆解进度

| 层级 | 状态 | 核心发现 |
|------|------|---------|
{chr(10).join(progress_rows)}

状态：⬜未开始 | 🔄进行中 | ✅已完成 | ⏭️已跳过

## 关键信息缺口
{gaps_text}

## 最新更新时间
{datetime.now().strftime("%Y-%m-%d %H:%M")}
"""
    safe_name_clean = safe_name
    cat_dir = os.path.join(settings.artifact_path, "teardown")
    os.makedirs(cat_dir, exist_ok=True)
    filename = f"{safe_name_clean}_00_拆解概览.md"
    cat_path = os.path.join(cat_dir, filename)
    with open(cat_path, "w", encoding="utf-8") as f:
        f.write(overview_content)

    session_dir = os.path.join(settings.artifact_path, session_id, "teardown")
    os.makedirs(session_dir, exist_ok=True)
    session_path = os.path.join(session_dir, filename)
    with open(session_path, "w", encoding="utf-8") as f:
        f.write(overview_content)

    return f"teardown/{filename}"


# ── Web search helper ──────────────────────────────────────

async def _search_for_layer(layer: str, product_name: str) -> str:
    """Search for real data for a given layer and return formatted results."""
    queries = SEARCH_QUERIES.get(layer, [])
    if not queries:
        return ""

    scraper = get_scraper()
    results_text = ""
    source_id = 0

    for query_template in queries[:4]:
        query = query_template.replace("{product}", product_name)
        try:
            result = await scraper.search(query=query, platforms=["H"], max_results=3)
            for item in result.items:
                source_id += 1
                results_text += (
                    f"  [H{source_id}] **{item.title}**\n"
                    f"    URL: {item.url}\n"
                    f"    摘要: {item.snippet[:300]}\n\n"
                )
        except Exception:
            continue

    if not results_text:
        return ""

    return f"""
## 🔍 实时搜索数据（{datetime.now().strftime('%Y-%m-%d %H:%M')} 采集）

以下数据通过实时网络搜索获取，用于辅助拆解分析。每条数据带有来源索引。
如果某项数据搜不到，请标注为「信息缺口」并提示用户自行查找。

{results_text}---
"""


# ── Main skill execution ───────────────────────────────────

async def execute_product_teardown(
    user_message: str,
    history: list[dict],
    session_id: str,
    llm_client,
    model: str,
):
    """Execute the interactive product teardown coaching flow.

    This is a conversational skill — the LLM acts as a coach guided by
    the PRODUCT_TEARDOWN_SYSTEM_PROMPT. We provide:
    1. The coaching system prompt
    2. Web search integration for data layers
    3. Document saving when layers are completed
    4. State tracking across turns
    """
    state = _load_state(session_id)

    # ── Detect phase from user message + history ──
    teardown_context = build_teardown_context(history, session_id)

    # Check if this is the first teardown message (init phase)
    is_first_message = state.get("current_layer") == "init" or not state.get("product_name")

    # Extract product name from user message if first time
    if is_first_message and not state.get("product_name"):
        product_name = _extract_product_name(user_message)
        if product_name:
            state["product_name"] = product_name
            # Detect purpose from message
            for kw, purpose in [
                ("面试", "面试准备"),
                ("竞品", "竞品分析"),
                ("复刻", "复刻创业"),
                ("学习", "学习研究"),
                ("了解", "学习研究"),
                ("分析", "竞品分析"),
            ]:
                if kw in user_message:
                    state["purpose"] = purpose
                    break
            if not state.get("purpose"):
                state["purpose"] = "学习研究"
            _save_state(session_id, state)

    # ── Search for real data: always driven by current layer ──
    search_context = ""
    current_layer = state.get("current_layer", "init")

    # Determine which layer to search — driven by teardown state progression
    # Every time we enter a new layer, we search for relevant real-world data
    search_layer = None

    # Init phase: search for basic product info (first message always)
    if current_layer == "init":
        search_layer = "init"
    # For the current active layer, search if we haven't searched this layer yet
    elif current_layer not in state.get("searched_layers", []):
        search_layer = current_layer

    # Run search for the determined layer
    if search_layer and search_layer in SEARCH_QUERIES:
        yield {
            "event": "tool_progress",
            "data": f"🔍 正在实时搜索「{LAYER_TEMPLATES.get(search_layer, {}).get('name', search_layer)}」相关数据...",
        }
        search_context = await _search_for_layer(search_layer, state.get("product_name", ""))
        if search_context:
            # Track which layers have been searched (avoid duplicate searches)
            state.setdefault("searched_layers", []).append(search_layer)
            _save_state(session_id, state)

            yield {
                "event": "tool_result",
                "data": json.dumps({
                    "action": "search_complete",
                    "layer": search_layer,
                    "layer_name": LAYER_TEMPLATES.get(search_layer, {}).get("name", search_layer),
                    "message": f"已采集 {LAYER_TEMPLATES.get(search_layer, {}).get('name', search_layer)} 实时数据，带来源索引。搜不到的信息标注为「信息缺口」。",
                }, ensure_ascii=False),
            }
        else:
            yield {
                "event": "tool_progress",
                "data": f"⚠️ {LAYER_TEMPLATES.get(search_layer, {}).get('name', search_layer)} 搜索未返回结果，将基于 LLM 知识库并标注「信息缺口」。",
            }

    # ── Build messages for LLM ──
    context_parts = [
        f"## 当前拆解状态\n"
        f"- 产品: {state.get('product_name', '未设定')}\n"
        f"- 拆解目的: {state.get('purpose', '未设定')}\n"
        f"- 范围: {state.get('scope', '全产品')}\n"
        f"- 当前层级: {state.get('current_layer', 'init')}\n"
        f"- 已完成层级: {', '.join(state.get('completed_layers', [])) or '无'}\n"
        f"- 已跳过层级: {', '.join(state.get('skipped_layers', [])) or '无'}\n",
    ]

    if search_context:
        context_parts.append(search_context)

    # Add previous teardown context from history
    recent_exchanges = []
    for msg in history[-20:]:
        role = msg.get("role", "")
        content = msg.get("content", "")
        if not content:
            continue
        if role == "user":
            recent_exchanges.append(f"[用户] {content[:500]}")
        elif role == "assistant":
            recent_exchanges.append(f"[助手] {content[:800]}")

    if recent_exchanges:
        context_parts.insert(1, "## 对话历史\n" + "\n".join(recent_exchanges[-16:]))

    full_context = "\n\n".join(context_parts)

    # Build the full user prompt
    coaching_prompt = (
        f"{full_context}\n\n"
        f"## 用户最新输入\n{user_message}\n\n"
        f"---\n"
        f"请按照你的教练角色和当前所处拆解阶段，引导用户推进拆解。\n"
        f"记住：你是教练，不是百科——引导用户自己输出判断。"
    )

    messages = [
        {"role": "system", "content": PRODUCT_TEARDOWN_SYSTEM_PROMPT},
        # Include a few recent history messages for context
        *[
            {"role": m["role"], "content": m["content"][:1500]}
            for m in history[-8:]
        ],
        {"role": "user", "content": coaching_prompt},
    ]

    # ── Stream LLM response ──
    yield {"event": "tool_start", "data": "AI产品拆解引擎已启动"}

    full_response = ""
    try:
        stream = await llm_client.chat.completions.create(
            model=model,
            messages=messages,
            stream=True,
            temperature=0.5,
            max_tokens=8192,
        )

        async for chunk in stream:
            delta = chunk.choices[0].delta
            if delta.content:
                full_response += delta.content
                yield {
                    "event": "token",
                    "data": delta.content,
                }

    except Exception as e:
        yield {
            "event": "error",
            "data": f"拆解引擎出错: {str(e)}",
        }
        yield {"event": "done"}
        return

    # ── Build full transcript entry for this turn ──
    timestamp = datetime.now().strftime("%H:%M")
    current_layer = state.get("current_layer", "init")
    layer_name = LAYER_TEMPLATES.get(current_layer, {}).get("name", current_layer)
    if current_layer == "init":
        layer_name = "初始化"

    turn_entry = ""
    if full_response.strip():
        turn_entry = (
            f"\n\n## 💬 {timestamp} — {layer_name}\n\n"
            f"**👤 用户**：{user_message[:500]}\n\n"
            f"**🤖 教练**：\n\n{full_response}\n\n"
            f"---\n"
        )
        state["full_transcript"] = state.get("full_transcript", "") + turn_entry
        _save_state(session_id, state)

    # ── Always save the MASTER transcript (complete, never truncated) ──
    _save_master_transcript(session_id, state)

    # ── After response: detect layer transitions ──
    import re
    layer_completion_markers = {
        "market": ["市场层.*完成", "市场层拆解完成", "进入商业层", "推进到商业层", "下一层.*商业"],
        "business": ["商业层.*完成", "商业层拆解完成", "进入用户层", "推进到用户层", "生成评测维度"],
        "user": ["用户层.*完成", "用户层拆解完成", "进入技术层", "推进到技术层"],
        "tech": ["技术层.*完成", "技术层拆解完成", "进入模型层", "推进到模型层"],
        "model": ["模型层.*完成", "模型层拆解完成", "进入基础层", "推进到基础层"],
        "foundation": ["基础层.*完成", "基础层拆解完成", "拆解总结", "进入总结", "汇总"],
    }

    completed_this_turn = None
    for layer, markers in layer_completion_markers.items():
        for marker in markers:
            if re.search(marker, full_response):
                if layer not in state.get("completed_layers", []):
                    completed_this_turn = layer
                break
        if completed_this_turn:
            break

    if completed_this_turn:
        layer = completed_this_turn
        state.setdefault("completed_layers", []).append(layer)

        # Extract one-line finding
        finding = _extract_finding(full_response[:2000])
        state.setdefault("layer_findings", {})[layer] = finding

        # ── Save layer document from the FULL transcript ──
        # Uses the complete conversation record as source, never truncated
        doc_content = _format_layer_document(
            layer_key=layer,
            product_name=state.get("product_name", "未知产品"),
            purpose=state.get("purpose", ""),
            accumulated_content=state.get("full_transcript", full_response),
        )
        saved_path = _save_teardown_doc(
            session_id=session_id,
            product_name=state.get("product_name", "产品"),
            layer_key=layer,
            content=doc_content,
        )

        # Also save current layer's in-progress as a snapshot
        _save_layer_snapshot(session_id, state, layer)

        # Update current layer to next
        layer_order = ["market", "business", "user", "tech", "model", "foundation"]
        if layer in layer_order:
            idx = layer_order.index(layer)
            state["current_layer"] = layer_order[idx + 1] if idx + 1 < len(layer_order) else "summary"
        _save_state(session_id, state)
        _save_overview(session_id, state)
        _save_master_transcript(session_id, state)

        yield {
            "event": "tool_result",
            "data": json.dumps({
                "action": "layer_saved",
                "layer": layer,
                "layer_name": LAYER_TEMPLATES.get(layer, {}).get("name", layer),
                "file_path": saved_path,
                "message": f"✅ {LAYER_TEMPLATES.get(layer, {}).get('name', layer)}文档已保存（含完整对话记录）。",
            }, ensure_ascii=False),
        }

    # Check if init phase detected product → move to market layer
    if state.get("current_layer") == "init" and state.get("product_name"):
        state["current_layer"] = "market"
        _save_state(session_id, state)
        _save_overview(session_id, state)
        _save_master_transcript(session_id, state)
        # Create initial skeleton for market layer
        _save_layer_snapshot(session_id, state, "market")

    yield {"event": "done"}


# ── Master transcript (complete conversation record) ────────

def _save_master_transcript(session_id: str, state: dict):
    """Save the FULL conversation transcript — always complete, never truncated.

    This is the source of truth. All layer documents and Feishu pushes
    derive from this complete record.
    """
    from app.config import get_settings
    settings = get_settings()

    product_name = state.get("product_name", "产品")
    safe_name = product_name.replace("/", "_").replace("\\", "_")[:40]
    transcript = state.get("full_transcript", "")

    now = datetime.now().strftime("%Y-%m-%d %H:%M")

    content = f"""# {product_name} — 完整拆解记录

> **拆解目的**：{state.get("purpose", "")}
> **范围**：{state.get("scope", "全产品")}
> **开始时间**：{state.get("started_at", "")}
> **最后更新**：{now}

---

## 六层进度

| 层级 | 状态 |
|------|------|
| 市场层 | {"✅已完成" if "market" in state.get("completed_layers", []) else "🔄进行中" if state.get("current_layer") == "market" else "⬜ 未开始"} |
| 商业层 | {"✅已完成" if "business" in state.get("completed_layers", []) else "🔄进行中" if state.get("current_layer") == "business" else "⬜ 未开始"} |
| 用户层 | {"✅已完成" if "user" in state.get("completed_layers", []) else "🔄进行中" if state.get("current_layer") == "user" else "⬜ 未开始"} |
| 技术层 | {"✅已完成" if "tech" in state.get("completed_layers", []) else "🔄进行中" if state.get("current_layer") == "tech" else "⬜ 未开始"} |
| 模型层 | {"✅已完成" if "model" in state.get("completed_layers", []) else "🔄进行中" if state.get("current_layer") == "model" else "⬜ 未开始"} |
| 基础层 | {"✅已完成" if "foundation" in state.get("completed_layers", []) else "🔄进行中" if state.get("current_layer") == "foundation" else "⬜ 未开始"} |

---

## 对话记录

{transcript if transcript else "⏳ 对话刚开始，内容将在后续回合中积累..."}

---
*完整记录 — 最后更新 {now}*
"""
    filename = f"{safe_name}_完整拆解记录.md"

    for dir_key in ["teardown", session_id]:
        if dir_key == "teardown":
            d = os.path.join(settings.artifact_path, "teardown")
        else:
            d = os.path.join(settings.artifact_path, session_id, "teardown")
        os.makedirs(d, exist_ok=True)
        path = os.path.join(d, filename)
        with open(path, "w", encoding="utf-8") as f:
            f.write(content)


# ── Layer snapshot (current state of a specific layer) ──────

def _save_layer_snapshot(session_id: str, state: dict, layer_key: str):
    """Save a per-layer snapshot derived from the master transcript.

    The snapshot includes the full transcript as context, so it's always
    a complete document — never just one turn's worth of content.
    """
    if layer_key == "init":
        return

    doc_content = _format_layer_document(
        layer_key=layer_key,
        product_name=state.get("product_name", "产品"),
        purpose=state.get("purpose", ""),
        accumulated_content=state.get("full_transcript", "⏳ 内容积累中..."),
    )
    _save_teardown_doc(
        session_id=session_id,
        product_name=state.get("product_name", "产品"),
        layer_key=layer_key,
        content=doc_content,
    )


# ── Helper: extract key finding from response ───────────────

def _extract_finding(text: str) -> str:
    """Extract a one-line summary from the LLM's response for the overview table."""
    import re
    # Look for patterns like "核心发现" or "结论" or numbered findings
    patterns = [
        r'核心发现[：:]\s*(.+?)(?:\n|$)',
        r'##\s*核心发现\s*\n\s*\d+\.\s*\*?\*?(.+?)\*?\*?(?:\n|$)',
        r'\*\*核心发现\*\*[：:]\s*(.+?)(?:\n|$)',
        r'^\d+\.\s*\*?\*?(.+?)\*?\*?$',
    ]
    for pat in patterns:
        m = re.search(pat, text, re.MULTILINE)
        if m:
            finding = m.group(1).strip()
            return finding[:80] + ("..." if len(finding) > 80 else "")
    # Fallback: first substantive line
    lines = [l.strip() for l in text.split("\n") if l.strip() and len(l.strip()) > 10]
    for line in lines[:5]:
        # Skip markdown headers and metadata
        if not line.startswith("#") and not line.startswith("|"):
            return line[:80] + ("..." if len(line) > 80 else "")
    return "拆解完成"


# ── Helper: format full transcript into structured layer doc ──

def _format_layer_document(
    layer_key: str,
    product_name: str,
    purpose: str,
    accumulated_content: str,
) -> str:
    """Format the FULL transcript into a structured layer document.

    KEY DESIGN: `accumulated_content` is the COMPLETE conversation transcript
    (all turns), not just one layer's content. This ensures no content is lost.
    """
    layer_info = LAYER_TEMPLATES.get(layer_key, {"name": layer_key, "sections": []})
    layer_name = layer_info["name"]
    sections = layer_info.get("sections", [])
    toc_lines = "\n".join(f"- {s}" for s in sections)
    now = datetime.now().strftime("%Y-%m-%d %H:%M")
    safe_name = product_name.replace("/", "_").replace("\\", "_")[:40]

    return f"""# {layer_name}拆解：{product_name}

> **拆解目的**：{purpose}
> **分析时间**：{now}
> **数据来源**：实时网络搜索 + LLM知识库，详见内容中的 [Hx] 索引
> **说明**：本文档包含从拆解开始到当前层级的**完整对话记录**，确保内容完整性

---

## 完整拆解进展

{accumulated_content if accumulated_content.strip() else "⏳ 本层拆解进行中，完整对话记录正在积累..."}

---

## {layer_name}涉及模块

{toc_lines}

---
*拆解时间：{now}  |  信息来源：实时搜索 + 教练分析 |  拆解引擎：AI PM Workbench*
"""


# ── Helper: extract product name ───────────────────────────

def _extract_product_name(message: str) -> str:
    """Extract the target product name from user message."""
    for kw in ["拆解", "分析", "拆", "看看", "了解", "研究"]:
        if kw in message:
            parts = message.split(kw, 1)
            if len(parts) > 1:
                name = parts[1].strip()
                # Clean up common suffixes
                for noise in [
                    "一下", "这个", "一下这个", "这款", "的架构", "怎么做",
                    "的产品", "怎么实现", "背后", "帮我", "能帮我", "请帮我",
                    "的技术", "的实现", "吧", "吗", "呢", "呀",
                ]:
                    name = name.replace(noise, "")
                name = name.strip().rstrip("。，.!！?？的").strip()
                if name and len(name) < 50:
                    return name
    # Fallback: last meaningful segment
    for kw in ["拆解", "分析", "拆"]:
        if kw in message:
            parts = message.split(kw, 1)
            if len(parts) > 1:
                return parts[1].strip()[:40]
    return message[:40]


# ── Skill Definition ───────────────────────────────────────

product_teardown_skill = SkillDefinition(
    name="product-teardown",
    display_name="AI产品拆解",
    description=(
        "AI产品逆向工程拆解引擎——六层框架（市场→商业→用户→技术→模型→基础）"
        "系统性还原AI产品完整架构。教练式引导，支持面试准备/竞品分析/复刻创业/学习研究，"
        "每层产出结构化文档"
    ),
    triggers=[
        "拆解", "逆向工程", "竞品分析", "产品拆解",
        "怎么做的", "怎么实现的", "架构", "帮我拆",
        "拆一下", "分析一下", "看看这个产品",
        "我想了解", "帮我分析", "面试要聊",
        "复刻", "学习一下", "技术栈",
        "产品分析", "深度拆解", "帮我看看",
    ],
    icon="search",
    execute=execute_product_teardown,
)
