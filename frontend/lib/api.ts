"use client";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// ── Session API ──────────────────────────────────────────
export async function fetchSessions() {
  const res = await fetch(`${API_BASE}/api/sessions`);
  if (!res.ok) throw new Error("Failed to fetch sessions");
  const data = await res.json();
  return data.sessions || [];
}

export async function createSession(title = "新对话") {
  const res = await fetch(`${API_BASE}/api/sessions?title=${encodeURIComponent(title)}`, {
    method: "POST",
  });
  if (!res.ok) throw new Error("Failed to create session");
  return res.json();
}

export async function fetchSession(sessionId: string) {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}`);
  if (!res.ok) throw new Error("Session not found");
  return res.json();
}

export async function deleteSession(sessionId: string) {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}`, {
    method: "DELETE",
  });
  return res.ok;
}

// ── Skills API ───────────────────────────────────────────
export async function fetchSkills() {
  const res = await fetch(`${API_BASE}/api/skills`);
  if (!res.ok) throw new Error("Failed to fetch skills");
  const data = await res.json();
  return data.skills || [];
}

// ── Chat SSE ─────────────────────────────────────────────
export interface SSECallbacks {
  onToken: (text: string) => void;
  onToolStart: (message: string) => void;
  onToolProgress: (message: string) => void;
  onToolResult: (data: any) => void;
  onSkillStart: (skillName: string) => void;
  onSkillDone: (skillName: string) => void;
  onError: (error: string) => void;
  onDone: () => void;
}

export async function sendMessage(
  sessionId: string,
  message: string,
  callbacks: SSECallbacks,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch(`${API_BASE}/api/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: sessionId,
      message,
    }),
    signal,
  });

  if (!response.ok) {
    if (signal?.aborted) return;
    callbacks.onError(`HTTP ${response.status}`);
    return;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    callbacks.onError("No response body");
    return;
  }

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    let done: boolean | undefined;
    let value: Uint8Array | undefined;
    try {
      const result = await reader.read();
      done = result.done;
      value = result.value;
    } catch {
      // Reader was cancelled (abort)
      break;
    }
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    // Parse SSE events
    const lines = buffer.split("\n");
    buffer = lines.pop() || ""; // keep incomplete line in buffer

    let currentEvent = "";
    for (const line of lines) {
      if (line.startsWith("event: ")) {
        currentEvent = line.slice(7).trim();
      } else if (line.startsWith("data: ")) {
        const rawData = line.slice(6);
        try {
          const parsed = JSON.parse(rawData);
          const eventType = parsed.event || currentEvent;
          const eventData = parsed.data;

          switch (eventType) {
            case "token":
              callbacks.onToken(eventData || "");
              break;
            case "tool_start":
              callbacks.onToolStart(eventData || "");
              break;
            case "tool_progress":
              callbacks.onToolProgress(eventData || "");
              break;
            case "tool_result":
              callbacks.onToolResult(
                typeof eventData === "string" ? JSON.parse(eventData) : eventData
              );
              break;
            case "skill_start":
              callbacks.onSkillStart(eventData || "");
              break;
            case "skill_done":
              callbacks.onSkillDone(eventData || "");
              break;
            case "error":
              callbacks.onError(eventData || "Unknown error");
              break;
            case "done":
              callbacks.onDone();
              break;
          }
        } catch {
          // If not valid JSON, treat as raw token
          if (currentEvent === "token") {
            callbacks.onToken(rawData);
          }
        }
      }
    }
  }

  // Flush remaining buffer content before finishing
  if (buffer.trim()) {
    callbacks.onToken(buffer);
  }

  // Ensure done is called (unless aborted)
  if (!signal?.aborted) {
    callbacks.onDone();
  }
}

// ── Documents API ────────────────────────────────────────
export interface DocumentItem {
  id: string;
  filename: string;
  category: string;
  category_name: string;
  icon: string;
  size_bytes: number;
  created_at: string;
  updated_at: string;
  relative_path: string;
}

export interface CategoryInfo {
  key: string;
  name: string;
  icon: string;
  description: string;
  count: number;
}

export interface DocumentListResponse {
  documents: DocumentItem[];
  total: number;
  categories: Record<string, CategoryInfo>;
}

export async function fetchDocuments(category?: string): Promise<DocumentListResponse> {
  const url = category
    ? `${API_BASE}/api/documents?category=${encodeURIComponent(category)}`
    : `${API_BASE}/api/documents`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch documents");
  return res.json();
}

/** Encode a document path for URLs: keep "/" as separator, encode each segment */
function encodeDocPath(docId: string): string {
  return docId
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export async function fetchDocumentContent(docId: string): Promise<{
  id: string;
  content: string | null;
  ext: string;
  size_bytes: number;
  binary?: boolean;
}> {
  const res = await fetch(`${API_BASE}/api/documents/${encodeDocPath(docId)}`);
  if (!res.ok) throw new Error("Document not found");
  return res.json();
}

export async function deleteDocument(docId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/documents/${encodeDocPath(docId)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete document");
}

// ── Feishu Push ──────────────────────────────────────────
export async function pushContentToFeishu(
  title: string,
  content: string,
  content_type: string = "markdown"
): Promise<{ success: boolean; doc_id?: string; url?: string }> {
  const res = await fetch(`${API_BASE}/api/documents/push-to-feishu`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, content, content_type }),
  });
  if (!res.ok) {
    let detail = "推送飞书失败";
    try {
      const errData = await res.json();
      // Extract nested detail from backend response
      if (errData.detail?.detail) detail = errData.detail.detail;
      else if (errData.detail) detail = typeof errData.detail === "string" ? errData.detail : JSON.stringify(errData.detail);
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}

export async function pushDocumentToFeishu(docId: string): Promise<{ success: boolean; doc_id?: string; url?: string }> {
  const res = await fetch(`${API_BASE}/api/documents/push-to-feishu/${encodeDocPath(docId)}`, {
    method: "POST",
  });
  if (!res.ok) {
    let detail = "推送飞书失败";
    try {
      const errData = await res.json();
      if (errData.detail?.detail) detail = errData.detail.detail;
      else if (errData.detail) detail = typeof errData.detail === "string" ? errData.detail : JSON.stringify(errData.detail);
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}

// ── File Upload ──────────────────────────────────────────
export async function uploadFile(file: File): Promise<any> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(`${API_BASE}/api/upload`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) throw new Error("Upload failed");
  return res.json();
}

/** Upload a PRD file and stream prototype generation via SSE. */
export async function uploadPrdAndGenerate(
  file: File,
  sessionId: string,
  callbacks: SSECallbacks,
  signal?: AbortSignal
): Promise<void> {
  const formData = new FormData();
  formData.append("file", file);

  const url = `${API_BASE}/api/upload/prd?session_id=${encodeURIComponent(sessionId)}`;
  const response = await fetch(url, {
    method: "POST",
    body: formData,
    signal,
  });

  if (!response.ok) {
    callbacks.onError(`Upload failed: HTTP ${response.status}`);
    return;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    callbacks.onError("No response body");
    return;
  }

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    let done: boolean | undefined;
    let value: Uint8Array | undefined;
    try {
      const result = await reader.read();
      done = result.done;
      value = result.value;
    } catch {
      break;
    }
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    let currentEvent = "";
    for (const line of lines) {
      if (line.startsWith("event: ")) {
        currentEvent = line.slice(7).trim();
      } else if (line.startsWith("data: ")) {
        const rawData = line.slice(6);
        try {
          const parsed = JSON.parse(rawData);
          const eventType = parsed.event || currentEvent;
          const eventData = parsed.data;

          switch (eventType) {
            case "token":
              callbacks.onToken(eventData || "");
              break;
            case "tool_start":
              callbacks.onToolStart(eventData || "");
              break;
            case "tool_progress":
              callbacks.onToolProgress(eventData || "");
              break;
            case "tool_result":
              callbacks.onToolResult(
                typeof eventData === "string" ? JSON.parse(eventData) : eventData
              );
              break;
            case "error":
              callbacks.onError(eventData || "Unknown error");
              break;
            case "done":
              callbacks.onDone();
              break;
          }
        } catch {
          if (currentEvent === "token") {
            callbacks.onToken(rawData);
          }
        }
      }
    }
  }

  if (!signal?.aborted) {
    callbacks.onDone();
  }
}
