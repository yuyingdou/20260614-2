"""Chat API with SSE streaming — messages persisted to SQLite."""
import json
import asyncio
from datetime import datetime
from fastapi import APIRouter, Request
from sse_starlette.sse import EventSourceResponse
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from app.models.database import async_session
from app.models.schemas import ChatRequest, SessionModel, MessageModel, new_id
from app.agents.engine import get_engine

router = APIRouter(prefix="/api/chat", tags=["chat"])


@router.options("/stream")
async def chat_stream_options():
    """Handle CORS preflight for the SSE stream endpoint."""
    return {}


@router.post("/stream")
async def chat_stream(request: ChatRequest):
    """SSE streaming chat endpoint. All data persisted to SQLite."""
    session_id = request.session_id
    user_message = request.message
    now = datetime.now()

    async with async_session() as db:
        # ── Ensure session exists in DB ──
        result = await db.execute(
            select(SessionModel)
            .options(selectinload(SessionModel.messages))
            .where(SessionModel.id == session_id)
        )
        session = result.scalar_one_or_none()

        if session is None:
            session = SessionModel(
                id=session_id,
                title=user_message[:30] + ("..." if len(user_message) > 30 else ""),
            )
            db.add(session)
            await db.flush()

        # ── Save user message ──
        user_msg = MessageModel(
            id=new_id(),
            session_id=session_id,
            role="user",
            content=user_message,
            sources=[],
        )
        db.add(user_msg)

        # ── Update session timestamp and auto-title ──
        session.updated_at = now
        if session.title == "新对话":
            # Auto-title from first message
            msg_count_result = await db.execute(
                select(MessageModel).where(MessageModel.session_id == session_id)
            )
            msg_count = len(msg_count_result.scalars().all())
            if msg_count <= 2:
                session.title = user_message[:30] + ("..." if len(user_message) > 30 else "")

        await db.commit()

        # ── Build history for LLM ──
        history_for_llm = [
            {"role": m.role, "content": m.content}
            for m in session.messages
        ]

    engine = get_engine()

    full_response = ""

    async def event_generator():
        nonlocal full_response
        try:
            async for event in engine.chat_stream(
                session_id=session_id,
                user_message=user_message,
                history=history_for_llm,
            ):
                event_type = event.get("event", "token")
                event_data = event.get("data", "")

                if event_type == "token":
                    full_response += event_data
                elif event_type == "skill_start":
                    full_response = f"🔧 正在运行 **{event_data}**...\n\n"

                yield {
                    "event": event_type,
                    "data": json.dumps(
                        {"event": event_type, "data": event_data},
                        ensure_ascii=False,
                    ),
                }
                await asyncio.sleep(0.01)

            # ── Save assistant message to DB ──
            if full_response:
                async with async_session() as db:
                    assistant_msg = MessageModel(
                        id=new_id(),
                        session_id=session_id,
                        role="assistant",
                        content=full_response,
                        sources=[],
                    )
                    db.add(assistant_msg)
                    # Update session timestamp
                    result = await db.execute(
                        select(SessionModel).where(SessionModel.id == session_id)
                    )
                    s = result.scalar_one_or_none()
                    if s:
                        s.updated_at = datetime.now()
                    await db.commit()

        except Exception as e:
            yield {
                "event": "error",
                "data": json.dumps(
                    {"event": "error", "data": str(e)},
                    ensure_ascii=False,
                ),
            }

    return EventSourceResponse(event_generator())
