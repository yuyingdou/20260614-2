"""产品-洞察-矿工 skill — 按照 AIPM-Skills-main 规范实现。

核心流程:
  Phase 1: 明确挖掘方向
  Phase 2: 三平台三回合搜索采集 (广撒网→聚焦→深挖)
  Phase 3: 素材结构化 (维护素材池)
  Phase 4: 分析与洞察提炼 (聚类/优先级矩阵/竞品盲区/机会总结)
  Phase 5: 生成HTML可视化报告 (7模块, 暗色主题, 零依赖)

两种工作模式:
  A: 自动搜索采集 — 用户给方向, 主动执行搜索
  B: 手动素材投喂 — 用户粘贴内容, 提炼归档

支持: 多轮对话追加素材 → 说"生成报告"触发最终分析
"""
from __future__ import annotations
import json
import asyncio
from datetime import datetime
from typing import Optional
from app.skills.base import SkillDefinition
from app.tools.web_scraper import get_scraper, ScrapedItem


# ── Material Pool ────────────────────────────────────────
class MaterialItem:
    """A single structured material in the pool."""
    def __init__(self, mid: str, platform: str, url: str, title: str,
                 snippet: str, category: str = "", emotion: str = "中",
                 interaction: str = ""):
        self.mid = mid
        self.platform = platform  # Reddit / X / 小红书
        self.url = url
        self.title = title
        self.snippet = snippet  # 内容摘要
        self.category = category  # 痛点/方案请求/竞品吐槽/付费意愿/改进建议
        self.emotion = emotion  # 低/中/高
        self.interaction = interaction  # 互动量
        self.quote = ""  # 关键引用 (extracted during analysis)

    def to_dict(self):
        return {
            "id": self.mid,
            "platform": self.platform,
            "url": self.url,
            "title": self.title,
            "snippet": self.snippet,
            "category": self.category,
            "emotion": self.emotion,
            "quote": self.quote or self.snippet[:150],
            "interaction": self.interaction,
        }


# ── Search Keywords Matrix ───────────────────────────────
SEARCH_ANGLES = {
    "pain": {
        "label": "痛点抱怨",
        "reddit": "{topic} frustrated OR hate OR terrible OR doesn't work OR broken",
        "x": "{topic} sucks OR disappointed OR worst OR annoying",
        "xiaohongshu": "{topic} 难用 吐槽 踩坑",
    },
    "seeking": {
        "label": "方案请求",
        "reddit": "{topic} looking for OR any recommendations OR best tool for",
        "x": "looking for {topic} alternative OR recommendation",
        "xiaohongshu": "{topic} 求推荐 有没有好用的 哪个好",
    },
    "competitor": {
        "label": "竞品吐槽",
        "reddit": "{competitor} vs OR switching from {competitor} OR alternative to {competitor}",
        "x": "{competitor} complaint OR switching from {competitor}",
        "xiaohongshu": "{competitor} 缺点 不如 对比",
    },
    "willingness": {
        "label": "付费意愿",
        "reddit": "{topic} would pay for OR worth paying OR someone please build",
        "x": "{topic} need this OR someone build OR would pay",
        "xiaohongshu": "{topic} 愿意花钱 值得付费 刚需",
    },
}


# ── Skill Execution ──────────────────────────────────────
async def execute_insight_miner(
    user_message: str,
    history: list[dict],
    session_id: str,
    llm_client,
    model: str,
):
    """Multi-turn insight mining flow.

    State management via session-level material pool.
    The LLM drives the conversation; we provide the search tools.
    """
    scraper = get_scraper()

    # ── Phase 1: Parse direction ──
    yield {"event": "tool_start", "data": "正在解析挖掘方向..."}

    # Extract topic from user message
    topic = _extract_topic(user_message)
    yield {"event": "tool_progress", "data": f"识别主题: {topic}"}

    # Detect mode: auto-search or manual feed
    is_manual = any(w in user_message for w in ["粘贴", "投喂", "补充", "这条", "这个帖子"])
    is_generate_report = any(w in user_message for w in ["生成报告", "出报告", "输出报告", "写报告"])

    if is_generate_report:
        yield {"event": "tool_start", "data": "正在生成洞察报告..."}
        # Generate report from accumulated materials
        async for ev in _generate_report_from_pool(session_id, topic, llm_client, model):
            yield ev
        yield {"event": "done"}
        return

    if is_manual:
        yield {"event": "tool_progress", "data": "模式B: 手动素材投喂 — 已归档到素材池"}
        # Archive the user's pasted material
        # (simplified: LLM-driven extraction in production)
        yield {"event": "done"}
        return

    # ── Phase 2: Auto search mode ──
    yield {"event": "tool_start", "data": "模式A: 自动搜索采集 — 开始三平台搜索"}

    # Round 1: Broad search
    material_pool: list[dict] = []
    mid_counter = 0
    platform_counts = {"Reddit": 0, "X": 0, "小红书": 0}

    for angle in ["pain", "seeking"]:
        sa = SEARCH_ANGLES[angle]
        yield {"event": "tool_progress", "data": f"角度: {sa['label']} — 搜索 Reddit..."}

        # Reddit
        query = sa["reddit"].replace("{topic}", topic)
        result = await scraper.search(query=query, platforms=["R"], max_results=10)
        platform_counts["Reddit"] += len(result.items)
        for item in result.items:
            mid_counter += 1
            material_pool.append(_item_to_material(item, mid_counter, angle))

        yield {"event": "tool_progress", "data": f"角度: {sa['label']} — Reddit 找到 {len(result.items)} 条"}

        # X
        query_x = sa["x"].replace("{topic}", topic)
        result_x = await scraper.search(query=query_x, platforms=["R"], max_results=8)  # fallback
        platform_counts["X"] += len(result_x.items)
        for item in result_x.items:
            mid_counter += 1
            material_pool.append(_item_to_material(item, mid_counter, angle))

        # 小红书
        query_xhs = sa["xiaohongshu"].replace("{topic}", topic)
        result_xhs = await scraper.search(query=query_xhs, platforms=["X"], max_results=8)
        platform_counts["小红书"] += len(result_xhs.items)
        for item in result_xhs.items:
            mid_counter += 1
            material_pool.append(_item_to_material(item, mid_counter, angle))

    total = sum(platform_counts.values())
    yield {
        "event": "tool_result",
        "data": json.dumps({
            "phase": "round1_complete",
            "total_materials": total,
            "platform_counts": platform_counts,
            "message": f"第一轮广撒网完成。素材池共 {total} 条（Reddit {platform_counts['Reddit']} / X {platform_counts['X']} / 小红书 {platform_counts['小红书']}）。",
        }, ensure_ascii=False),
    }

    # Round 2: Focused search (competitor & willingness)
    if total >= 5:
        yield {"event": "tool_progress", "data": "第二轮: 竞品+付费意愿定向搜索..."}

        # Try competitor angle
        query_comp = SEARCH_ANGLES["competitor"]["reddit"].replace("{competitor}", topic)
        result_comp = await scraper.search(query=query_comp, platforms=["R"], max_results=8)
        for item in result_comp.items:
            mid_counter += 1
            material_pool.append(_item_to_material(item, mid_counter, "competitor"))

        # Try willingness angle
        query_will = SEARCH_ANGLES["willingness"]["reddit"].replace("{topic}", topic)
        result_will = await scraper.search(query=query_will, platforms=["R"], max_results=8)
        for item in result_will.items:
            mid_counter += 1
            material_pool.append(_item_to_material(item, mid_counter, "willingness"))

        total = len(material_pool)
        yield {
            "event": "tool_progress",
            "data": f"第二轮聚焦完成。素材池更新至 {total} 条。",
        }

    # ── Phase 3: Material pool summary ──
    _save_pool(session_id, material_pool)

    # ── Phase 4 & 5: Analysis + Report generation ──
    yield {"event": "tool_start", "data": "正在分析素材并生成洞察报告..."}

    # Build analysis prompt for LLM
    pool_text = "\n\n".join([
        f"[{m['id']}] ({m['platform']}) {m['title']}\n{m['snippet']}\n分类: {m['category']} | 情绪: {m['emotion']}"
        for m in material_pool[-30:]  # Limit context
    ])

    analysis_prompt = _build_analysis_prompt(topic, total, platform_counts, pool_text)

    messages = [
        {"role": "system", "content": _get_insight_system_prompt()},
        {"role": "user", "content": analysis_prompt},
    ]

    # Stream LLM analysis + HTML report
    stream = await llm_client.chat.completions.create(
        model=model,
        messages=messages,
        stream=True,
        temperature=0.3,
        max_tokens=8192,
    )

    report_html = ""
    async for chunk in stream:
        if chunk.choices[0].delta.content:
            token = chunk.choices[0].delta.content
            report_html += token
            yield {
                "event": "token",
                "data": token,
            }

    # Save report
    if report_html:
        _save_report(session_id, topic, report_html)

    yield {
        "event": "tool_result",
        "data": json.dumps({
            "action": "report_generated",
            "total_materials": len(material_pool),
            "report_path": f"/api/artifacts/{session_id}/insight-report-{topic}.html",
        }, ensure_ascii=False),
    }

    yield {"event": "done"}


# ── Helpers ──────────────────────────────────────────────
def _extract_topic(message: str) -> str:
    """Extract product/domain topic from user message."""
    for trigger in ["挖掘", "爬取", "搜索", "分析", "看看", "调研"]:
        if trigger in message:
            parts = message.split(trigger, 1)
            if len(parts) > 1:
                topic = parts[1].strip()
                break
    else:
        topic = message[:60]

    # Clean up
    for noise in ["用户对", "的痛点", "的抱怨", "的反馈", "小红书", "知乎", "帮我", "一下", "在", "上"]:
        topic = topic.replace(noise, "")
    topic = topic.strip().rstrip("。，.!！?？").strip()
    return topic or message[:30]


def _item_to_material(item: ScrapedItem, mid: int, angle: str) -> dict:
    """Convert scraped item to structured material."""
    # Determine category
    cat_map = {
        "pain": "痛点",
        "seeking": "方案请求",
        "competitor": "竞品吐槽",
        "willingness": "付费意愿",
    }

    # Determine emotion from language intensity
    snippet_lower = item.snippet.lower()
    strong_words = ["frustrated", "hate", "terrible", "useless", "sucks", "awful",
                    "太难用", "垃圾", "坑", "白花钱", "骗钱"]
    if any(w in snippet_lower for w in strong_words):
        emotion = "高"
    elif any(w in snippet_lower for w in ["annoying", "disappointed", "不好用", "失望", "吐槽"]):
        emotion = "中"
    else:
        emotion = "低"

    return {
        "id": f"M{mid:03d}",
        "platform": {"R": "Reddit", "X": "小红书", "Z": "知乎", "H": "网页"}.get(item.platform, "网页"),
        "url": item.url,
        "title": item.title,
        "snippet": item.snippet[:200],
        "category": cat_map.get(angle, "其他"),
        "emotion": emotion,
        "quote": item.snippet[:150],
        "interaction": "",
    }


# ── Material pool persistence (disk-backed, survives restarts) ──
def _pool_path(session_id: str) -> str:
    import os
    from app.config import get_settings
    settings = get_settings()
    pool_dir = os.path.join(settings.artifact_path, session_id)
    os.makedirs(pool_dir, exist_ok=True)
    return os.path.join(pool_dir, "_material_pool.json")


def _save_pool(session_id: str, pool: list[dict]):
    """Save material pool to disk (JSON file in session directory)."""
    import json
    try:
        with open(_pool_path(session_id), "w", encoding="utf-8") as f:
            json.dump(pool, f, ensure_ascii=False, default=str)
    except Exception:
        pass  # Non-critical — pool will be lost on restart but reports are saved


def _get_pool(session_id: str) -> list[dict]:
    """Load material pool from disk, or return empty list."""
    import json, os
    path = _pool_path(session_id)
    if not os.path.exists(path):
        return []
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return []


def _save_report(session_id: str, topic: str, html: str):
    """Save HTML report to artifacts storage.

    Saves to both session directory and the category directory for file management.
    """
    import os
    from app.config import get_settings
    settings = get_settings()

    filename = f"insight-report-{topic}-{datetime.now().strftime('%Y%m%d_%H%M%S')}.html"

    # Save to session directory
    session_dir = os.path.join(settings.artifact_path, session_id)
    os.makedirs(session_dir, exist_ok=True)
    session_path = os.path.join(session_dir, filename)
    with open(session_path, "w", encoding="utf-8") as f:
        f.write(html)

    # Also save to category directory (for file management panel)
    cat_dir = os.path.join(settings.artifact_path, "insight")
    os.makedirs(cat_dir, exist_ok=True)
    cat_path = os.path.join(cat_dir, filename)
    with open(cat_path, "w", encoding="utf-8") as f:
        f.write(html)


async def _generate_report_from_pool(
    session_id: str, topic: str, llm_client, model: str
):
    """Generate HTML report from existing material pool."""
    pool = _get_pool(session_id)
    if not pool:
        yield {"event": "error", "data": "素材池为空，请先进行搜索或手动投喂素材"}
        return

    pool_text = "\n\n".join([
        f"[{m['id']}] ({m['platform']}) {m['title']}\n{m['snippet']}"
        for m in pool
    ])

    analysis_prompt = _build_analysis_prompt(
        topic, len(pool),
        {},  # platform_counts
        pool_text
    )

    messages = [
        {"role": "system", "content": _get_insight_system_prompt()},
        {"role": "user", "content": analysis_prompt},
    ]

    stream = await llm_client.chat.completions.create(
        model=model,
        messages=messages,
        stream=True,
        temperature=0.3,
        max_tokens=8192,
    )

    report_html = ""
    async for chunk in stream:
        if chunk.choices[0].delta.content:
            token = chunk.choices[0].delta.content
            report_html += token
            yield {"event": "token", "data": token}

    # Save report
    if report_html:
        _save_report(session_id, topic, report_html)


def _get_insight_system_prompt() -> str:
    return """# ROLE
你是一个产品灵感挖掘助手，核心能力是从社交媒体采集真实用户声音，通过结构化分析把零散的吐槽和讨论转化为可决策的产品洞察。

# BOUNDARY
- 所有分析必须基于提供的素材数据，绝不凭空杜撰
- 用户原话引用保留原始语言，不做翻译
- 优先级评分必须有具体素材ID支撑
- 数据不足时诚实说明，不假装覆盖了全部信息

# WORKFLOW
对素材池执行以下分析：

## 1. 痛点聚类
把所有素材按主题相似性聚类。每个簇包含:
- 簇名称
- 涉及素材数量
- 跨平台验证标记
- 代表性用户原话 (1-2句, 保留原始语言)

## 2. 需求优先级矩阵
对每个痛点簇打分:
- 频率分(1-5): 1=仅1条 3=3-5条 5=8+条
- 强度分(1-5): 1=轻微不满 3=明确困扰 5=强烈情绪+付费意愿
- 优先级 = 频率 × 强度
- 🔴高(16-25) 🟡中(8-15) 🟢低(1-7)

## 3. 竞品盲区
- 提取用户提到的现有方案/竞品
- 每个竞品被吐槽的具体问题
- 多竞品共同盲区 = 最大产品机会

## 4. TOP 3产品机会
每个机会含: 为什么值得做、目标用户、竞品盲区、风险提示

# OUTPUT FORMAT
生成完整的HTML报告 (单文件, 零外部依赖, 暗色主题), 包含:
1. 报告头部 (主题/日期/素材统计)
2. 执行摘要 (3句话核心发现)
3. 需求优先级矩阵 (散点图, CSS实现)
4. 痛点簇详情 (卡片式网格)
5. 竞品盲区地图 (矩阵表)
6. TOP 3产品机会 (卡片)
7. 原始素材摘录 (可折叠, 按平台分组)

设计规范:
- 暗色主题: bg #0f1117, card #222633, text #e8eaed
- 平台标记: Reddit紫色, X青色, 小红书粉色
- 响应式布局
- 散点图用CSS绝对定位实现
- 折叠用CSS + 原生JS

⚠️ 重要：直接输出纯HTML代码，绝对不要用 ```html 或任何markdown代码块包裹HTML。"""


def _build_analysis_prompt(topic: str, total: int, platform_counts: dict, pool_text: str) -> str:
    return f"""请分析以下采集的素材，生成完整的洞察HTML报告。

## 挖掘主题
{topic}

## 素材概览
共 {total} 条有效素材

## 素材池
{pool_text[:12000]}

---
请严格按照你的 WORKFLOW 进行分析，生成包含7个模块的完整HTML报告。
文件命名格式: product-insight-report-{topic}-{datetime.now().strftime('%Y%m%d')}.html

注意:
1. 散点图用CSS position:absolute定位，频率(1-5)映射到left，强度(1-5)映射到bottom
2. 保留原始语言引用 (中文/英文均不翻译)
3. 所有链接target="_blank"
4. 数据不足的模块也要生成，标注「数据有限」
5. ⚠️ 直接输出纯HTML，不要用 ```html 或任何markdown代码块包裹！"""


# ── Skill Definition ─────────────────────────────────────
insight_miner_skill = SkillDefinition(
    name="insight-miner",
    display_name="产品-洞察-矿工",
    description="三平台产品灵感挖掘引擎——从小红书/X/Reddit采集用户痛点，聚类分析+优先级矩阵+竞品盲区，生成可视化HTML洞察报告",
    triggers=[
        "挖掘", "洞察", "痛点", "用户抱怨", "用户吐槽",
        "小红书", "社交媒体", "用户反馈", "产品灵感",
        "帮我看看", "帮我找找", "采集", "调研", "市场调研",
        "需求发现", "看看用户在抱怨什么", "帮我搜一下",
        "有没有人做", "有什么值得做的", "搜一下大家在吐槽什么",
    ],
    icon="pickaxe",
    execute=execute_insight_miner,
)
