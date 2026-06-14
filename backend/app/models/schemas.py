"""Pydantic data models and SQLAlchemy ORM models."""
from __future__ import annotations
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field
import uuid

from sqlalchemy import Column, String, Text, DateTime, ForeignKey, JSON
from sqlalchemy.orm import relationship
from app.models.database import Base


def new_id() -> str:
    return uuid.uuid4().hex[:12]


# ════════════════════════════════════════════════════════════
# SQLAlchemy ORM Models (database persistence)
# ════════════════════════════════════════════════════════════

class SessionModel(Base):
    """Chat session stored in SQLite."""
    __tablename__ = "sessions"

    id = Column(String(32), primary_key=True, default=new_id)
    title = Column(String(200), default="新对话")
    active_skill = Column(String(50), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=False)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now, nullable=False)

    messages = relationship("MessageModel", back_populates="session",
                            cascade="all, delete-orphan",
                            order_by="MessageModel.created_at")

    def to_dict(self, include_messages: bool = False) -> dict:
        result = {
            "id": self.id,
            "title": self.title,
            "active_skill": self.active_skill,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_messages:
            result["messages"] = [m.to_dict() for m in (self.messages or [])]
        return result


class MessageModel(Base):
    """Chat message stored in SQLite."""
    __tablename__ = "messages"

    id = Column(String(32), primary_key=True, default=new_id)
    session_id = Column(String(32), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(16), nullable=False)  # user | assistant | system | tool
    content = Column(Text, default="")
    sources = Column(JSON, default=list)
    created_at = Column(DateTime, default=datetime.now, nullable=False)

    session = relationship("SessionModel", back_populates="messages")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "session_id": self.session_id,
            "role": self.role,
            "content": self.content,
            "sources": self.sources or [],
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


# ════════════════════════════════════════════════════════════
# Pydantic API Models (request/response validation)
# ════════════════════════════════════════════════════════════

# ── Source Index ──────────────────────────────────────────
class Source(BaseModel):
    id: str  # e.g. "X3", "Z12"
    platform: str  # X=小红书, Z=知乎, R=Reddit, H=网页
    url: str
    title: str
    snippet: str
    collected_at: datetime = Field(default_factory=datetime.now)


# ── Session ──────────────────────────────────────────────
class SessionBase(BaseModel):
    title: str = "新对话"


class SessionCreate(SessionBase):
    id: str = Field(default_factory=new_id)


class Session(SessionBase):
    id: str
    created_at: datetime = Field(default_factory=datetime.now)
    updated_at: datetime = Field(default_factory=datetime.now)
    active_skill: Optional[str] = None


# ── Message ──────────────────────────────────────────────
class Message(BaseModel):
    id: str = Field(default_factory=new_id)
    session_id: str
    role: str  # user | assistant | system | tool
    content: str
    sources: list[Source] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=datetime.now)


# ── Artifact ─────────────────────────────────────────────
class Artifact(BaseModel):
    id: str = Field(default_factory=new_id)
    session_id: str
    skill_name: str
    artifact_type: str  # insight_report | prd_files
    files: list[str] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=datetime.now)


# ── Chat Request / Response ──────────────────────────────
class ChatRequest(BaseModel):
    session_id: str
    message: str
    files: list[str] = Field(default_factory=list)  # uploaded file paths


class ChatEvent(BaseModel):
    event: str  # token | tool_start | tool_progress | tool_result | skill_start | skill_done | error | done
    data: Optional[str] = None
    metadata: Optional[dict] = None


# ── Skill Definition ─────────────────────────────────────
class SkillInfo(BaseModel):
    name: str
    display_name: str
    description: str
    triggers: list[str]
    icon: str = "sparkles"  # lucide icon name
