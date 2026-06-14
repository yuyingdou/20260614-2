"""Session management API routes — persisted to SQLite."""
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update, delete
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.models.database import get_db, async_session
from app.models.schemas import SessionModel, MessageModel, new_id

router = APIRouter(prefix="/api/sessions", tags=["sessions"])


@router.get("")
async def list_sessions():
    """Get all sessions, ordered by updated_at desc."""
    async with async_session() as db:
        result = await db.execute(
            select(SessionModel).order_by(SessionModel.updated_at.desc())
        )
        sessions = result.scalars().all()
        return {"sessions": [s.to_dict() for s in sessions]}


@router.post("")
async def create_session(title: str = "新对话"):
    """Create a new chat session."""
    session = SessionModel(id=new_id(), title=title)
    async with async_session() as db:
        db.add(session)
        await db.commit()
        await db.refresh(session)
        return session.to_dict()


@router.get("/{session_id}")
async def get_session(session_id: str):
    """Get a single session with its messages."""
    async with async_session() as db:
        result = await db.execute(
            select(SessionModel)
            .options(selectinload(SessionModel.messages))
            .where(SessionModel.id == session_id)
        )
        session = result.scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        return session.to_dict(include_messages=True)


@router.delete("/{session_id}")
async def delete_session(session_id: str):
    """Delete a session and its messages (cascade)."""
    async with async_session() as db:
        result = await db.execute(
            select(SessionModel).where(SessionModel.id == session_id)
        )
        session = result.scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        await db.delete(session)
        await db.commit()
        return {"ok": True}
