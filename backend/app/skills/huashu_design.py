"""画书设计 — HTML高保真原型生成器，按 huashu-design 规范实现。

核心流程:
  1. 接收PRD文档或需求描述
  2. 解析PRD提取关键信息
  3. LLM 生成 HTML 原型代码
  4. 保存为 .html 文件到 prototype 分类
  5. 支持PRD文件上传 → 自动生成原型

与洞察矿工/PRD写作者/产品拆解不同，这是一个设计生成技能：
- LLM 担任原型设计师
- 产出是可直接打开的HTML文件
- 支持设计方向选择
- 内置反AI slop规则
"""
from __future__ import annotations
import json
import os
import re
from datetime import datetime
from app.skills.base import SkillDefinition
from app.prompts.huashu_design import (
    HUASHU_DESIGN_SYSTEM_PROMPT,
    PRD_PARSE_PROMPT,
    PROTOTYPE_GENERATION_PROMPT,
    DESIGN_DIRECTIONS,
    build_huashu_context,
)


# ── State persistence ──────────────────────────────────────

def _state_path(session_id: str) -> str:
    from app.config import get_settings
    s = get_settings()
    d = os.path.join(s.artifact_path, session_id)
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, "_huashu_state.json")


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
        "product_type": "",
        "prd_content": "",
        "prd_analysis": {},
        "design_direction": "minimal",
        "generated_html": "",
        "prototype_files": [],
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

def _save_prototype_html(
    session_id: str,
    product_name: str,
    html_content: str,
    variant: str = "",
) -> str | None:
    """Save a generated HTML prototype and return the relative path."""
    from app.config import get_settings
    settings = get_settings()

    safe_name = product_name.replace("/", "_").replace("\\", "_")[:30]
    variant_suffix = f"_{variant}" if variant else ""
    filename = f"{safe_name}{variant_suffix}_原型.html"

    # Save to category directory
    cat_dir = os.path.join(settings.artifact_path, "prototype")
    os.makedirs(cat_dir, exist_ok=True)
    cat_path = os.path.join(cat_dir, filename)
    with open(cat_path, "w", encoding="utf-8") as f:
        f.write(html_content)

    # Also save to session directory
    session_dir = os.path.join(settings.artifact_path, session_id, "prototype")
    os.makedirs(session_dir, exist_ok=True)
    session_path = os.path.join(session_dir, filename)
    with open(session_path, "w", encoding="utf-8") as f:
        f.write(html_content)

    return f"prototype/{filename}"


def _extract_product_name(user_message: str, prd_content: str = "") -> str:
    """Extract product name from user message or PRD content."""
    # Try to find product name patterns in message
    patterns = [
        r"「(.+?)」",
        r"《(.+?)》",
        r"产品名[称称]?[：:]\s*(.+?)(?:\n|$)",
        r"为(.+?)做",
        r"给(.+?)做",
    ]
    for pattern in patterns:
        m = re.search(pattern, user_message)
        if m:
            name = m.group(1).strip()
            if len(name) < 30 and len(name) > 1:
                return name

    # Try PRD content
    if prd_content:
        for line in prd_content.split("\n")[:20]:
            line = line.strip()
            if line.startswith("# ") and "PRD" not in line and "需求" not in line:
                name = line.lstrip("# ").strip()[:30]
                if name:
                    return name

    return "未命名产品"


def _parse_prd_with_llm(prd_content: str, llm_client, model: str) -> dict:
    """Use LLM to parse PRD content into structured analysis."""
    # This is a sync wrapper for async — called within the execute flow
    import asyncio

    async def _parse():
        messages = [
            {"role": "system", "content": "你是一个PRD分析助手。提取PRD中的结构化信息，输出JSON。"},
            {"role": "user", "content": PRD_PARSE_PROMPT.format(prd_content=prd_content[:8000])},
        ]
        try:
            resp = await llm_client.chat.completions.create(
                model=model,
                messages=messages,
                temperature=0.3,
                max_tokens=2048,
            )
            text = resp.choices[0].message.content or ""
            # Try to extract JSON
            json_match = re.search(r'\{[\s\S]*\}', text)
            if json_match:
                return json.loads(json_match.group())
            return {"raw_analysis": text}
        except Exception:
            return {"raw_analysis": "PRD解析失败，将基于原始内容生成原型"}

    try:
        loop = asyncio.get_event_loop()
        if loop.is_running():
            # In async context — create new event loop in thread (fallback)
            import concurrent.futures
            with concurrent.futures.ThreadPoolExecutor() as executor:
                future = executor.submit(asyncio.run, _parse())
                return future.result(timeout=30)
        else:
            return loop.run_until_complete(_parse())
    except Exception:
        return {"raw_analysis": "PRD解析失败，将基于原始内容生成原型"}


# ── Main skill execution ───────────────────────────────────

async def execute_huashu_design(
    user_message: str,
    history: list[dict],
    session_id: str,
    llm_client,
    model: str,
):
    """Execute the huashu-design prototype generation flow.

    Two modes:
    A: User provides PRD content → parse → generate prototype
    B: User describes requirements → generate prototype directly
    """
    state = _load_state(session_id)

    # ── Detect mode ──
    # Mode A: PRD upload / paste
    has_prd = False
    prd_content = ""

    # Check if user pasted PRD content (long text with markdown structure)
    if len(user_message) > 500 and any(kw in user_message for kw in
        ["# PRD", "# 产品需求", "## 背景", "## 需求描述", "功能需求", "用户故事"]):
        has_prd = True
        prd_content = user_message
    # Check if a file was uploaded (check history for uploaded PRD)
    elif state.get("prd_content"):
        has_prd = True
        prd_content = state["prd_content"]

    # Mode B: Direct request — check for explicit prototype request
    is_direct_request = any(kw in user_message for kw in [
        "生成原型", "做原型", "原型生成", "生成界面", "做个原型",
        "prototype", "mockup", "出原型",
    ])

    # ── Extract product name ──
    product_name = _extract_product_name(user_message, prd_content)
    if not state.get("product_name") and product_name:
        state["product_name"] = product_name

    if has_prd and prd_content and not state.get("prd_content"):
        state["prd_content"] = prd_content
    _save_state(session_id, state)

    # ── Yield skill start ──
    yield {"event": "tool_start", "data": "画书设计引擎已启动"}

    # ── Phase 1: Design direction selection ──
    # If user message contains direction keywords, auto-select
    direction = state.get("design_direction", "minimal")
    for key, d_info in DESIGN_DIRECTIONS.items():
        if d_info["name"] in user_message or key in user_message.lower():
            direction = key
            state["design_direction"] = direction
            break

    # If user hasn't specified direction and no PRD parsed yet, ask
    if not has_prd and not is_direct_request:
        # User is just chatting — provide general response
        direction_info = DESIGN_DIRECTIONS.get(direction, DESIGN_DIRECTIONS["minimal"])
        design_context = build_huashu_context(history, session_id)

        messages = [
            {"role": "system", "content": HUASHU_DESIGN_SYSTEM_PROMPT},
            {"role": "user", "content": (
                f"{design_context}\n"
                f"用户说：{user_message}\n\n"
                f"你是原型设计师。如果用户想生成原型但还没提供PRD或足够信息，"
                f"请引导用户提供PRD文档或更详细的需求描述。"
                f"如果用户只是咨询设计相关的问题，请用专业知识回答。\n\n"
                f"当前设计方向偏好: {direction_info['name']}"
            )},
        ]

        try:
            stream = await llm_client.chat.completions.create(
                model=model,
                messages=messages,
                stream=True,
                temperature=0.7,
                max_tokens=4096,
            )
            async for chunk in stream:
                delta = chunk.choices[0].delta
                if delta.content:
                    yield {"event": "token", "data": delta.content}
        except Exception as e:
            yield {"event": "error", "data": f"设计引擎出错: {str(e)}"}
            yield {"event": "done"}
            return

        yield {"event": "done"}
        return

    # ── Phase 2: Parse PRD (if available) ──
    if has_prd and prd_content and not state.get("prd_analysis"):
        yield {"event": "tool_progress", "data": "📋 正在解析PRD文档..."}

        prd_analysis = _parse_prd_with_llm(prd_content, llm_client, model)
        state["prd_analysis"] = prd_analysis
        state["product_name"] = prd_analysis.get("product_name", state.get("product_name", "未命名"))
        state["product_type"] = prd_analysis.get("product_type", "web")
        _save_state(session_id, state)

        yield {
            "event": "tool_result",
            "data": json.dumps({
                "action": "prd_parsed",
                "product_name": state["product_name"],
                "product_type": state["product_type"],
                "message": f"✅ PRD解析完成 — 产品: {state['product_name']}, 类型: {state['product_type']}",
            }, ensure_ascii=False),
        }

    # ── Phase 3: Generate HTML prototype ──
    yield {"event": "tool_progress", "data": "🎨 正在生成HTML原型..."}

    direction_info = DESIGN_DIRECTIONS.get(direction, DESIGN_DIRECTIONS["minimal"])

    # Build generation prompt
    prd_analysis_text = json.dumps(state.get("prd_analysis", {}), ensure_ascii=False, indent=2)
    if prd_content and not state.get("prd_analysis"):
        # Use raw PRD content if parsing failed
        prd_analysis_text = f"原始PRD内容:\n{prd_content[:6000]}"

    direction_text = (
        f"风格: {direction_info['name']}\n"
        f"配色: {direction_info['colors']}\n"
        f"描述: {direction_info['description']}"
    )

    gen_prompt = PROTOTYPE_GENERATION_PROMPT.format(
        prd_analysis=prd_analysis_text,
        direction=direction_text,
    )

    messages = [
        {"role": "system", "content": HUASHU_DESIGN_SYSTEM_PROMPT},
        {"role": "user", "content": gen_prompt},
    ]

    full_response = ""
    try:
        stream = await llm_client.chat.completions.create(
            model=model,
            messages=messages,
            stream=True,
            temperature=0.6,
            max_tokens=16384,
        )

        async for chunk in stream:
            delta = chunk.choices[0].delta
            if delta.content:
                full_response += delta.content
                yield {"event": "token", "data": delta.content}

    except Exception as e:
        yield {"event": "error", "data": f"原型生成出错: {str(e)}"}
        yield {"event": "done"}
        return

    # ── Phase 4: Extract HTML and save ──
    html_match = re.search(r'```html\n([\s\S]*?)\n```', full_response)
    if not html_match:
        html_match = re.search(r'```HTML\n([\s\S]*?)\n```', full_response)
    if not html_match:
        # Try to find HTML content without code block
        if full_response.strip().startswith("<!DOCTYPE") or full_response.strip().startswith("<html"):
            html_content = full_response.strip()
        else:
            # No HTML found — the response is just explanation
            html_content = ""
    else:
        html_content = html_match.group(1).strip()

    if html_content:
        saved_path = _save_prototype_html(
            session_id=session_id,
            product_name=state.get("product_name", "产品"),
            html_content=html_content,
        )
        state["generated_html"] = html_content
        state.setdefault("prototype_files", []).append(saved_path)
        _save_state(session_id, state)

        yield {
            "event": "tool_result",
            "data": json.dumps({
                "action": "prototype_saved",
                "file_path": saved_path,
                "product_name": state.get("product_name"),
                "html_preview": html_content[:500] if len(html_content) > 500 else html_content,
                "message": f"✅ 原型已保存为 HTML 文件，可在文件管理中查看和下载",
            }, ensure_ascii=False),
        }
    else:
        yield {
            "event": "tool_result",
            "data": json.dumps({
                "action": "no_html",
                "message": "⚠️ 未检测到HTML代码块，响应已按markdown格式展示。如需生成可视化原型，请提供更详细的PRD内容。",
            }, ensure_ascii=False),
        }

    yield {"event": "done"}


# ── PRD File Upload Handler ───────────────────────────────

async def handle_prd_upload(
    file_content: str,
    filename: str,
    session_id: str,
    llm_client,
    model: str,
):
    """Handle a PRD file upload — parse it and generate a prototype.

    This is called from the file upload endpoint when a .md/.txt file is uploaded.
    Returns a generator yielding SSE events.
    """
    state = _load_state(session_id)
    state["prd_content"] = file_content
    product_name = _extract_product_name(filename, file_content)
    if product_name and not state.get("product_name"):
        state["product_name"] = product_name
    _save_state(session_id, state)

    yield {"event": "tool_progress", "data": f"📎 已接收PRD文件: {filename}"}

    # Auto-generate prototype
    async for event in execute_huashu_design(
        user_message=f"基于PRD文件 {filename} 生成产品原型",
        history=[{"role": "user", "content": f"[上传文件: {filename}]\n{file_content[:500]}"}],
        session_id=session_id,
        llm_client=llm_client,
        model=model,
    ):
        yield event


# ── Skill Definition ───────────────────────────────────────

huashu_design_skill = SkillDefinition(
    name="huashu-design",
    display_name="画书设计",
    description="从PRD文档生成高保真HTML产品原型，支持设计变体和交互Demo",
    triggers=[
        # 原型类
        "做原型", "生成原型", "原型设计", "原型生成", "出原型",
        "prototype", "mockup", "UI mockup", "hi-fi",
        # 设计Demo类
        "设计Demo", "交互原型", "HTML演示", "做个HTML页面",
        "app原型", "iOS原型", "移动应用mockup",
        # 设计探索类
        "设计变体", "设计探索", "设计方向", "设计风格",
        # PRD生成原型
        "PRD生成原型", "需求文档生成原型", "根据PRD",
        # 简单触发
        "画个原型", "帮我设计个",
    ],
    icon="palette",
    execute=execute_huashu_design,
)
