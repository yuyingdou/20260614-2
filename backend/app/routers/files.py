"""File upload API routes — supports PRD upload → prototype generation."""
import os
import uuid
from fastapi import APIRouter, UploadFile, File, HTTPException, Query
from fastapi.responses import StreamingResponse
from app.config import get_settings

router = APIRouter(prefix="/api/upload", tags=["files"])

settings = get_settings()

TEXT_EXTENSIONS = {".md", ".txt", ".markdown"}


@router.post("")
async def upload_file(file: UploadFile = File(...)):
    """Upload a file (image, document, etc.).

    For text files (.md/.txt), also returns the file content so the
    frontend can use it for PRD-to-prototype generation.
    """
    # Validate size
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    content = await file.read()
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Max {settings.max_upload_size_mb}MB.",
        )

    # Generate unique filename
    ext = os.path.splitext(file.filename or ".bin")[1].lower()
    filename = f"{uuid.uuid4().hex}{ext}"
    filepath = os.path.join(settings.upload_path, filename)

    # Ensure upload dir exists
    os.makedirs(settings.upload_path, exist_ok=True)

    # Save file
    with open(filepath, "wb") as f:
        f.write(content)

    result = {
        "filename": file.filename,
        "path": filepath,
        "size_bytes": len(content),
        "content_type": file.content_type,
        "is_prd": ext in TEXT_EXTENSIONS,
    }

    # For text files, include content for PRD-to-prototype flow
    if ext in TEXT_EXTENSIONS:
        try:
            text_content = content.decode("utf-8")
            result["text_content"] = text_content[:50000]  # Cap at 50KB
            result["text_content_truncated"] = len(content) > 50000
        except UnicodeDecodeError:
            result["text_content"] = None  # Binary file with text extension

    return result


@router.post("/prd")
async def upload_prd_and_generate(
    file: UploadFile = File(...),
    session_id: str = Query(..., description="Session ID for prototype generation"),
):
    """Upload a PRD file (.md/.txt) and trigger prototype generation.

    Returns an SSE stream with prototype generation progress.
    """
    from app.agents.engine import get_engine
    from app.skills.huashu_design import handle_prd_upload

    # Validate
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    content = await file.read()
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Max {settings.max_upload_size_mb}MB.",
        )

    ext = os.path.splitext(file.filename or ".bin")[1].lower()
    if ext not in TEXT_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="PRD files must be .md or .txt format",
        )

    # Save file
    safe_name = f"{uuid.uuid4().hex}{ext}"
    filepath = os.path.join(settings.upload_path, safe_name)
    os.makedirs(settings.upload_path, exist_ok=True)
    with open(filepath, "wb") as f:
        f.write(content)

    try:
        text_content = content.decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="Unable to read file as UTF-8 text")

    # Get engine and LLM client
    engine = get_engine()

    async def event_generator():
        async for event in handle_prd_upload(
            file_content=text_content,
            filename=file.filename or "prd.md",
            session_id=session_id,
            llm_client=engine.client,
            model=engine.model,
        ):
            import json
            yield f"event: {event['event']}\ndata: {json.dumps(event.get('data', ''), ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
