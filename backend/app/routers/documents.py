"""Document management API — browse generated documents by category."""
import os
import json
import uuid
from datetime import datetime
from pathlib import Path
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from app.config import get_settings
from app.services.feishu import push_to_feishu

router = APIRouter(prefix="/api/documents", tags=["documents"])

settings = get_settings()

# ── Category definitions (extensible) ─────────────────────
CATEGORIES = {
    "prd": {
        "name": "PRD需求文档",
        "icon": "file-text",
        "description": "AI 生成的产品需求文档",
        "extensions": [".md"],
    },
    "insight": {
        "name": "洞察报告",
        "icon": "trending-up",
        "description": "洞察矿工生成的可视化报告",
        "extensions": [".html"],
    },
    "teardown": {
        "name": "产品拆解",
        "icon": "search",
        "description": "AI产品逆向工程拆解文档",
        "extensions": [".md"],
    },
    "prototype": {
        "name": "产品原型",
        "icon": "palette",
        "description": "画书设计生成的HTML产品原型",
        "extensions": [".html"],
    },
    "general": {
        "name": "其他文档",
        "icon": "folder",
        "description": "其他生成的文档和文件",
        "extensions": [".md", ".html", ".txt", ".json"],
    },
}


# ── Helpers ──────────────────────────────────────────────
def _scan_category(category_key: str) -> list[dict]:
    """Scan a category directory and return sorted document list."""
    if category_key not in CATEGORIES:
        return []

    cat = CATEGORIES[category_key]
    docs = []
    cat_path = os.path.join(settings.artifact_path, category_key)

    if not os.path.isdir(cat_path):
        return []

    for root, dirs, files in os.walk(cat_path):
        for filename in files:
            ext = os.path.splitext(filename)[1].lower()
            if ext not in cat["extensions"]:
                continue
            fullpath = os.path.join(root, filename)
            relpath = os.path.relpath(fullpath, settings.artifact_path)
            stat = os.stat(fullpath)
            docs.append({
                "id": relpath.replace("\\", "/"),
                "filename": filename,
                "category": category_key,
                "category_name": cat["name"],
                "icon": cat["icon"],
                "size_bytes": stat.st_size,
                "created_at": datetime.fromtimestamp(stat.st_ctime).isoformat(),
                "updated_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
                "relative_path": relpath.replace("\\", "/"),
            })

    # Sort newest first
    docs.sort(key=lambda d: d["updated_at"], reverse=True)
    return docs


def _get_doc_path(doc_id: str) -> str:
    """Resolve document ID to absolute file path, with security check."""
    # Security: prevent path traversal
    safe_id = doc_id.replace("\\", "/").lstrip("/")
    if ".." in safe_id:
        raise HTTPException(status_code=400, detail="Invalid document path")
    fullpath = os.path.join(settings.artifact_path, safe_id)
    if not os.path.isfile(fullpath):
        raise HTTPException(status_code=404, detail="Document not found")
    return fullpath


def _ensure_dirs():
    """Ensure all category directories exist."""
    for key in CATEGORIES:
        os.makedirs(os.path.join(settings.artifact_path, key), exist_ok=True)


# ── Routes ───────────────────────────────────────────────
# Static routes MUST come before dynamic {doc_id:path} routes

@router.get("/categories/list")
async def list_categories():
    """Return the category definitions (for frontend to build folder tree)."""
    _ensure_dirs()
    result = {}
    for key, cat in CATEGORIES.items():
        docs = _scan_category(key)
        result[key] = {
            **cat,
            "count": len(docs),
            "documents": docs,
        }
    return {"categories": result}


@router.get("")
async def list_documents(category: str | None = None):
    """List all documents, optionally filtered by category."""
    _ensure_dirs()

    if category and category not in CATEGORIES:
        raise HTTPException(status_code=400, detail=f"Unknown category: {category}")

    if category:
        docs = _scan_category(category)
    else:
        docs = []
        for key in CATEGORIES:
            docs.extend(_scan_category(key))
        docs.sort(key=lambda d: d["updated_at"], reverse=True)

    # Build summary by category
    categories_summary = {}
    for key, cat in CATEGORIES.items():
        cat_docs = _scan_category(key)
        categories_summary[key] = {
            "key": key,
            "name": cat["name"],
            "icon": cat["icon"],
            "description": cat["description"],
            "count": len(cat_docs),
        }

    return {
        "documents": docs,
        "total": len(docs),
        "categories": categories_summary,
    }


@router.get("/{doc_id:path}")
async def get_document(doc_id: str):
    """Get document content by ID (relative path)."""
    fullpath = _get_doc_path(doc_id)
    ext = os.path.splitext(fullpath)[1].lower()

    try:
        with open(fullpath, "r", encoding="utf-8") as f:
            content = f.read()
    except UnicodeDecodeError:
        with open(fullpath, "rb") as f:
            content = f.read()
        return {
            "id": doc_id,
            "content": None,
            "binary": True,
            "size_bytes": os.path.getsize(fullpath),
        }

    return {
        "id": doc_id,
        "content": content,
        "ext": ext,
        "size_bytes": len(content.encode("utf-8")),
    }


@router.delete("/{doc_id:path}")
async def delete_document(doc_id: str):
    """Delete a document."""
    fullpath = _get_doc_path(doc_id)
    try:
        os.remove(fullpath)
        # Clean up empty parent directories
        parent = os.path.dirname(fullpath)
        while parent.startswith(settings.artifact_path):
            try:
                if os.listdir(parent):
                    break
                os.rmdir(parent)
                parent = os.path.dirname(parent)
            except OSError:
                break
        return {"status": "deleted", "id": doc_id}
    except OSError as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete: {e}")


# ── Feishu Push ──────────────────────────────────────────
class FeishuPushRequest(BaseModel):
    title: str
    content: str
    content_type: str = "markdown"  # 'markdown' or 'html'


@router.post("/push-to-feishu")
async def push_document_to_feishu(req: FeishuPushRequest):
    """Push a document to Feishu Docs."""
    result = await push_to_feishu(
        title=req.title,
        content=req.content,
        content_type=req.content_type,
    )
    if "error" in result:
        raise HTTPException(status_code=500, detail=result.get("detail", result["error"]))
    return result


@router.post("/push-to-feishu/{doc_id:path}")
async def push_existing_doc_to_feishu(doc_id: str):
    """Push an existing saved document to Feishu Docs."""
    fullpath = _get_doc_path(doc_id)
    ext = os.path.splitext(fullpath)[1].lower()
    filename = os.path.basename(fullpath)

    try:
        with open(fullpath, "r", encoding="utf-8") as f:
            content = f.read()
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="Binary files cannot be pushed to Feishu")

    content_type = "html" if ext in (".html", ".htm") else "markdown"

    result = await push_to_feishu(
        title=filename.rsplit(".", 1)[0],
        content=content,
        content_type=content_type,
    )
    if "error" in result:
        raise HTTPException(status_code=500, detail=result.get("detail", result["error"]))
    return result
