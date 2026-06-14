"""Feishu (Lark) API integration — push documents to Feishu Docs."""
from __future__ import annotations
import asyncio
import json
import re
import time
import base64
import zlib
import httpx
from app.config import get_settings

FEISHU_BASE = "https://open.feishu.cn/open-apis"

# ── Mermaid diagram rendering (via kroki.io API) ────

def _encode_mermaid_kroki(code: str) -> str:
    """Encode mermaid code for kroki.io using zlib + base64url.

    kroki.io URL format: https://kroki.io/mermaid/png/{encoded}
    where encoded = base64url(zlib_compress(mermaid_code))
    """
    compressed = zlib.compress(code.encode("utf-8"), level=9)
    encoded = base64.urlsafe_b64encode(compressed).decode("ascii").rstrip("=")
    return encoded


def _is_mermaid_block(para: str) -> tuple[bool, str]:
    """Check if a paragraph is a mermaid code block and extract the code.

    Returns (is_mermaid, mermaid_code) — code is empty string if not mermaid.
    """
    if para.startswith("```mermaid") or para.startswith("```mermaid\n"):
        parts = para.split("\n", 1)
        code = parts[1].strip() if len(parts) > 1 else ""
        # Remove trailing ``` if present
        if code.endswith("```"):
            code = code[:-3].strip()
        return True, code
    return False, ""


async def _render_mermaid_image(code: str) -> bytes | None:
    """Render mermaid code to PNG image via mermaid.ink.

    Returns PNG image bytes, or None if rendering fails.
    """
    try:
        encoded = _encode_mermaid_pako(code)
        url = f"https://mermaid.ink/img/pako:{encoded}?type=png"
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.get(url)
            if resp.status_code == 200 and resp.headers.get("content-type", "").startswith("image"):
                return resp.content
            return None
    except Exception:
        return None


async def _upload_image_to_feishu(
    client: httpx.AsyncClient,
    headers: dict,
    image_bytes: bytes,
    filename: str = "diagram.png",
) -> str | None:
    """Upload an image to Feishu and return the image_token.

    Returns image_token string, or None if upload fails.
    """
    try:
        # Feishu image upload API
        upload_url = f"{FEISHU_BASE}/drive/v1/medias/upload_all"
        # Use multipart form upload
        files = {
            "file": (filename, image_bytes, "image/png"),
        }
        upload_headers = {
            "Authorization": headers["Authorization"],
            # Don't set Content-Type — httpx sets it for multipart
        }
        upload_resp = await client.post(
            upload_url,
            headers=upload_headers,
            files={"file": (filename, image_bytes, "image/png")},
            data={
                "file_name": filename,
                "parent_type": "docx_image",
                "parent_node": "",  # Will be set by Feishu
                "size": str(len(image_bytes)),
            },
        )
        upload_data = upload_resp.json()
        if upload_data.get("code") == 0:
            return upload_data.get("data", {}).get("file_token", "")
        return None
    except Exception:
        return None

# ── Token cache (avoid regenerating on every request) ──
_token_cache: dict = {"token": "", "expires_at": 0}


async def _get_tenant_token() -> str:
    """Get tenant_access_token using app credentials (with cache)."""
    # Return cached token if still valid (with 60s safety margin)
    if _token_cache["token"] and time.time() < _token_cache["expires_at"] - 60:
        return _token_cache["token"]

    settings = get_settings()
    if not settings.feishu_app_id or not settings.feishu_app_secret:
        raise ValueError("Feishu App ID or App Secret not configured")

    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(
            f"{FEISHU_BASE}/auth/v3/tenant_access_token/internal",
            json={
                "app_id": settings.feishu_app_id,
                "app_secret": settings.feishu_app_secret,
            },
        )
        data = resp.json()
        if data.get("code") != 0:
            raise Exception(f"Feishu auth failed: {data.get('msg', 'unknown')}")
        _token_cache["token"] = data["tenant_access_token"]
        # Token typically expires in ~2h; the API returns `expire` in seconds
        _token_cache["expires_at"] = time.time() + data.get("expire", 7000)
        return _token_cache["token"]


def _strip_html(text: str) -> list[str]:
    """Extract readable text paragraphs from HTML content."""
    text = re.sub(r"<style[^>]*>[\s\S]*?</style>", "", text, flags=re.IGNORECASE)
    text = re.sub(r"<script[^>]*>[\s\S]*?</script>", "", text, flags=re.IGNORECASE)
    text = re.sub(r"<br\s*/?>", "\n", text)
    text = re.sub(r"</?(div|p|h[1-6]|li|tr|section|article|header|footer)[^>]*>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", "", text)
    text = text.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
    text = text.replace("&quot;", '"').replace("&#x27;", "'")
    return [p.strip() for p in text.split("\n") if p.strip()]


def _split_markdown(content: str) -> list[str]:
    """Split markdown into paragraphs suitable for Feishu blocks.

    Preserves multi-line paragraphs, code blocks, and tables as coherent units.
    Only splits by ``\\n`` when lines are distinct markdown items (headings,
    list items, horizontal rules).
    """
    raw_paras = content.split("\n\n")
    paragraphs: list[str] = []
    in_code_block = False

    for rp in raw_paras:
        rp = rp.strip()
        if not rp:
            continue

        # ── Code fence blocks: keep entire block as one unit ──
        if rp.startswith("```"):
            in_code_block = not in_code_block
            paragraphs.append(rp)
            continue

        if in_code_block:
            paragraphs.append(rp)
            continue

        # ── Single line ──
        lines = [l.strip() for l in rp.split("\n") if l.strip()]
        if len(lines) == 1:
            paragraphs.append(lines[0])
            continue

        # ── Multi-line: check if lines are distinct markdown items ──
        # Lines starting with these markers are independent items
        md_markers = ("#", "- ", "* ", "> ", "|", "---", "***", "___",
                       "1. ", "2. ", "3. ", "4. ", "5. ", "6. ", "7. ", "8. ", "9. ")

        has_markers = any(
            any(l.startswith(m) for m in md_markers)
            for l in lines
        )
        is_table = all("|" in l for l in lines) if lines else False

        if is_table:
            # Keep table as a single block (use pipe-delimited text)
            paragraphs.append("\n".join(lines))
        elif has_markers:
            # Split into individual items for list/heading lines,
            # but keep sub-lines with their parent item
            grouped: list[str] = []
            for line in lines:
                if any(line.startswith(m) for m in md_markers):
                    grouped.append(line)
                elif grouped:
                    # Continuation of previous item — append to it
                    grouped[-1] = grouped[-1] + " " + line
                else:
                    grouped.append(line)
            paragraphs.extend(grouped)
        else:
            # Regular multi-line paragraph — keep together
            paragraphs.append(" ".join(lines))

    return paragraphs


def _para_to_block(para: str, content_type: str) -> dict:
    """Convert a paragraph to a Feishu block dict.

    Uses block_type 2 (text) for bullets/quotes since those complex types
    require nested parent structures. Headings use proper heading types.
    Code blocks are rendered as monospace text.
    """
    block_type = 2  # text
    text_content = para
    code_language = ""

    # ── Detect code fences ──
    if para.startswith("```"):
        parts = para.split("\n", 1)
        fence_header = parts[0].strip()
        code_language = fence_header[3:].strip()  # e.g. "mermaid", "python", ""
        if len(parts) > 1:
            text_content = parts[1]
        else:
            text_content = ""  # opening fence with no content
        # If it's just a closing fence, skip
        if not code_language and not text_content:
            return None  # type: ignore — filtered out by caller
        # Render as monospace code block
        block_type = 2
        if text_content:
            text_content = f"[Code{f' ({code_language})' if code_language else ''}]\n{text_content}"

    if content_type == "markdown" and not para.startswith("```"):
        if para.startswith("# "):
            block_type = 3; text_content = para[2:]
        elif para.startswith("## "):
            block_type = 4; text_content = para[3:]
        elif para.startswith("### "):
            block_type = 5; text_content = para[4:]
        elif para.startswith("#### "):
            block_type = 6; text_content = para[5:]
        elif para.startswith("##### "):
            block_type = 7; text_content = para[6:]
        elif para.startswith("###### "):
            block_type = 8; text_content = para[7:]
        elif para.startswith("- ") or para.startswith("* "):
            text_content = "• " + para[2:]
        elif para.startswith("> "):
            text_content = "│ " + para[2:]
        elif para.startswith("---") or para.startswith("***") or para.startswith("___"):
            text_content = "—" * 20  # horizontal rule placeholder

    # Feishu text element has a 5000-char limit per text_run
    MAX_CHARS = 4800
    if len(text_content) > MAX_CHARS:
        text_content = text_content[:MAX_CHARS] + "\n\n[... 内容过长已截断，建议在电脑上查看完整文档 ...]"

    heading_map = {3: "heading1", 4: "heading2", 5: "heading3",
                   6: "heading4", 7: "heading5", 8: "heading6"}
    field = heading_map.get(block_type, "text")

    return {
        "block_type": block_type,
        field: {
            "elements": [{"text_run": {"content": text_content}}],
            "style": {},
        },
    }


async def create_feishu_doc(title: str, content: str, content_type: str = "markdown") -> dict:
    """Create a Feishu Doc and push content to it.

    Returns: dict with { doc_id, url }
    """
    token = await _get_tenant_token()
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    # Use a longer timeout for the batch push operations
    client_timeout = httpx.Timeout(30.0, connect=15.0, read=45.0, write=45.0)

    async with httpx.AsyncClient(timeout=client_timeout) as client:
        # Step 1: Create empty doc
        resp = await client.post(
            f"{FEISHU_BASE}/docx/v1/documents",
            headers=headers,
            json={"title": title},
        )
        try:
            data = resp.json()
        except Exception:
            raise Exception(f"创建飞书文档失败: HTTP {resp.status_code} — {resp.text[:300]}")

        if data.get("code") != 0:
            raise Exception(f"创建飞书文档失败: [{data.get('code')}] {data.get('msg', 'unknown')}")

        doc = data.get("data", {}).get("document", {})
        document_id = doc.get("document_id", "")
        if not document_id:
            raise Exception(f"Missing document_id in response: {json.dumps(data)}")
        doc_url = doc.get("url") or f"https://bytedance.feishu.cn/docx/{document_id}"

        # Step 2: Get page block_id
        resp2 = await client.get(
            f"{FEISHU_BASE}/docx/v1/documents/{document_id}/blocks",
            headers=headers,
        )
        try:
            blocks_data = resp2.json()
        except Exception:
            raise Exception(f"获取文档结构失败: HTTP {resp2.status_code}")

        if blocks_data.get("code") != 0:
            raise Exception(f"获取文档结构失败: [{blocks_data.get('code')}] {blocks_data.get('msg')}")

        page_block_id = None
        for item in blocks_data.get("data", {}).get("items", []):
            if item.get("block_type") == 1:  # page
                page_block_id = item["block_id"]
                break
        if not page_block_id:
            raise Exception("Page block not found")

        # Step 3: Prepare content — handle mermaid diagrams specially
        if content_type == "html":
            paragraphs = _strip_html(content)
            children = []
            for para in paragraphs:
                block = _para_to_block(para, content_type)
                if block is not None:
                    children.append(block)
        else:
            # Parse markdown into paragraphs, then convert mermaid blocks to images
            raw_paragraphs = _split_markdown(content)
            children = []
            mermaid_count = 0

            for para in raw_paragraphs:
                is_mermaid, mermaid_code = _is_mermaid_block(para)

                if is_mermaid and mermaid_code.strip():
                    # ── Render mermaid diagram to image ──
                    mermaid_count += 1
                    image_bytes = await _render_mermaid_image(mermaid_code)

                    if image_bytes:
                        # Upload to Feishu and get image token
                        image_token = await _upload_image_to_feishu(
                            client, headers, image_bytes, f"diagram_{mermaid_count}.png"
                        )
                        if image_token:
                            # Create Feishu image block (block_type=27)
                            children.append({
                                "block_type": 27,
                                "image": {
                                    "token": image_token,
                                    "width": 800,
                                    "height": 400,
                                },
                            })
                            continue

                    # If rendering/upload failed, show a placeholder
                    children.append(_para_to_block(
                        f"📊 图表 {mermaid_count}（Mermaid格式，请在PM工作台中查看渲染效果）\n{mermaid_code[:300]}",
                        content_type,
                    ))
                else:
                    # ── Regular text paragraph ──
                    block = _para_to_block(para, content_type)
                    if block is not None:
                        children.append(block)

        # Step 4: Add children blocks in batches (with retry)
        BATCH = 50
        MAX_RETRIES = 3
        blocks_pushed = 0

        for i in range(0, len(children), BATCH):
            batch = children[i:i + BATCH]
            batch_num = i // BATCH + 1

            # Small delay between batches to avoid frequency limits (99991400)
            if batch_num > 1:
                await _sleep(0.8)

            for attempt in range(MAX_RETRIES):
                add_resp = await client.post(
                    f"{FEISHU_BASE}/docx/v1/documents/{document_id}/blocks/{page_block_id}/children",
                    headers=headers,
                    json={"children": batch, "index": -1},
                )
                try:
                    add_data = add_resp.json()
                except Exception:
                    if attempt < MAX_RETRIES - 1:
                        await _sleep(1.0 * (attempt + 1))
                        continue
                    raise Exception(f"飞书API返回异常 (batch {batch_num}): HTTP {add_resp.status_code}")

                code = add_data.get("code", -1)
                if code == 0:
                    blocks_pushed += len(batch)
                    break
                elif code in (99991400, 99991600, 99991601):
                    # Rate limit / frequency limit — retry with exponential backoff
                    if attempt < MAX_RETRIES - 1:
                        delay = 3.0 * (attempt + 1)
                        await _sleep(delay)
                        continue
                    raise Exception(
                        f"飞书API频率限制 (batch {batch_num}), "
                        f"已重试{MAX_RETRIES}次仍失败: [{code}] {add_data.get('msg')}"
                    )
                elif code == 1254102:
                    # Token expired — refresh and retry
                    _token_cache["token"] = ""
                    token = await _get_tenant_token()
                    headers["Authorization"] = f"Bearer {token}"
                    if attempt < MAX_RETRIES - 1:
                        continue
                    raise Exception(f"飞书Token过期重试失败 (batch {batch_num})")
                else:
                    raise Exception(
                        f"飞书添加内容失败 (batch {batch_num}): "
                        f"[{code}] {add_data.get('msg', 'unknown')}"
                    )

        return {"doc_id": document_id, "url": doc_url, "title": title, "blocks_pushed": blocks_pushed}


def _sleep(seconds: float):
    """Async sleep helper."""
    return asyncio.sleep(seconds)


async def push_to_feishu(title: str, content: str, content_type: str = "markdown") -> dict:
    """Push a document to Feishu. Main entry point."""
    settings = get_settings()
    if not settings.feishu_app_id or not settings.feishu_app_secret:
        return {"error": "飞书未配置", "detail": "请在 .env 中设置 FEISHU_APP_ID 和 FEISHU_APP_SECRET"}

    try:
        result = await create_feishu_doc(title, content, content_type)
        return {"success": True, **result}
    except Exception as e:
        error_msg = str(e) or f"{type(e).__name__}"
        print(f"[Feishu Push Error] {type(e).__name__}: {error_msg}")
        return {"error": "推送失败", "detail": error_msg}
