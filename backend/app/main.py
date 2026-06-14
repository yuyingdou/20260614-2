"""FastAPI application entry point."""
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import get_settings
from app.models.database import init_db
from app.routers import chat, sessions, files, documents


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup / shutdown lifecycle."""
    settings = get_settings()
    # Ensure storage directories exist
    os.makedirs(settings.storage_path, exist_ok=True)
    os.makedirs(settings.artifact_path, exist_ok=True)
    os.makedirs(settings.upload_path, exist_ok=True)
    print(f"[OK] Storage ready at {settings.storage_path}")

    # Initialize database tables
    await init_db()
    print(f"[OK] Database ready at {settings.database_url}")

    print(f"[OK] Using LLM: {settings.deepseek_model} @ {settings.deepseek_base_url}")
    yield


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        description="AI 产品经理工作台智能体 — API",
        version="0.1.0",
        lifespan=lifespan,
    )

    # CORS
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins.split(","),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Routes
    app.include_router(chat.router)
    app.include_router(sessions.router)
    app.include_router(files.router)
    app.include_router(documents.router)

    # Skill list endpoint
    @app.get("/api/skills")
    async def list_skills():
        from app.agents.skill_registry import list_skills
        return {"skills": list_skills()}

    # Health check
    @app.get("/api/health")
    async def health():
        return {"status": "ok", "app": settings.app_name}

    return app


app = create_app()
