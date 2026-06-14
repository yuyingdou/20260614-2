"""Agent engine — orchestrates skill execution and LLM calls."""
from __future__ import annotations
import asyncio
import json
from typing import AsyncGenerator
from openai import AsyncOpenAI
from app.config import get_settings
from app.agents.skill_registry import match_skill, get_skill
from app.skills.base import SkillDefinition
from app.models.schemas import Source

settings = get_settings()


class AgentEngine:
    """Core agent that handles chat, skill matching, and tool execution."""

    def __init__(self):
        self.client = AsyncOpenAI(
            api_key=settings.deepseek_api_key,
            base_url=settings.deepseek_base_url,
        )
        self.model = settings.deepseek_model

    async def chat_stream(
        self,
        session_id: str,
        user_message: str,
        history: list[dict],
    ) -> AsyncGenerator[dict, None]:
        """Process a user message and yield SSE events."""

        # Step 1: Try to match a skill
        skill = match_skill(user_message)

        if skill:
            yield {"event": "skill_start", "data": skill.display_name}

            # Execute the skill
            if skill.execute:
                async for event in skill.execute(
                    user_message=user_message,
                    history=history,
                    session_id=session_id,
                    llm_client=self.client,
                    model=self.model,
                ):
                    yield event

            yield {"event": "skill_done", "data": skill.name}
        else:
            # General chat — stream LLM response
            async for event in self._general_chat(user_message, history):
                yield event

    async def _general_chat(
        self,
        user_message: str,
        history: list[dict],
    ) -> AsyncGenerator[dict, None]:
        """Handle general (non-skill) conversation."""
        messages = [
            {
                "role": "system",
                "content": (
                    "你是 AI 产品经理工作台的智能助手。\n\n"
                    "## 核心技能\n"
                    "1. **产品-洞察-矿工**：挖掘用户在社交媒体上的痛点反馈\n"
                    "2. **AI-代理-PRD-写作者**：撰写正式的 AI 产品需求文档\n"
                    "3. **AI产品拆解**：六层框架（市场→商业→用户→技术→模型→基础）逆向还原AI产品架构\n"
                    "4. **画书设计**：从PRD文档生成高保真HTML产品原型，支持设计变体和交互Demo\n\n"
                    "## 数据纪律（最高优先级）\n"
                    "1. **有数据就用数据**：优先使用对话历史中的洞察矿工产出、用户上传文件、用户粘贴内容\n"
                    "2. **没数据就跑爬虫**：涉及竞品/价格/市场数据时，应建议用户使用洞察矿工或 PRD 写作者技能\n"
                    "3. **所有结论挂索引**：每个数据声称标注来源，格式 [X3] [R1] [H5] 等\n"
                    "4. **禁止捏造**：没有数据支撑的数字/比例/增长率一律不写，缺失标注 [待补充: 需X数据]\n\n"
                    "请用中文回复，保持专业、简洁。如果用户的问题匹配上述技能，"
                    "建议用户使用对应技能获得更专业的产出。"
                ),
            },
            *history[-10:],  # Last 10 messages for context
            {"role": "user", "content": user_message},
        ]

        stream = await self.client.chat.completions.create(
            model=self.model,
            messages=messages,
            stream=True,
            temperature=0.7,
        )

        async for chunk in stream:
            if chunk.choices[0].delta.content:
                yield {
                    "event": "token",
                    "data": chunk.choices[0].delta.content,
                }

        yield {"event": "done"}


# Singleton
_engine: AgentEngine | None = None


def get_engine() -> AgentEngine:
    global _engine
    if _engine is None:
        _engine = AgentEngine()
    return _engine
