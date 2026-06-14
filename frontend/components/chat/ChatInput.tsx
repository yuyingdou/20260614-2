"use client";

import { useState, useRef, useEffect, useCallback, KeyboardEvent } from "react";
import { Send, Square } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { sendMessage, createSession } from "@/lib/api";
import SkillBar from "./SkillBar";

export default function ChatInput() {
  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const {
    currentSessionId,
    isStreaming,
    setStreaming,
    appendStreamContent,
    setStreamingSkill,
    addMessage,
    stopStreaming,
    createLocalSession,
  } = useAppStore();

  useEffect(() => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, 180) + "px";
    }
  }, [input]);

  const handleSend = useCallback(async () => {
    const trimmed = input.trim();

    if (isStreaming) {
      abortRef.current?.abort();
      stopStreaming();
      return;
    }

    if (!trimmed) return;

    let sessionId = currentSessionId;
    if (!sessionId) {
      try {
        const session = await createSession("新对话");
        sessionId = session.id as string;
        const state = useAppStore.getState();
        state.setSessions([session, ...state.sessions]);
        state.setCurrentSession(sessionId as string);
      } catch {
        sessionId = createLocalSession();
      }
    }

    const userMsg = {
      id: `msg_${Date.now()}`,
      session_id: sessionId,
      role: "user" as const,
      content: trimmed,
      sources: [],
      created_at: new Date().toISOString(),
    };
    addMessage(userMsg);
    setInput("");
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await sendMessage(
        sessionId,
        trimmed,
        {
          onToken: (text) => { appendStreamContent(text); },
          onToolStart: (msg) => { appendStreamContent(msg + "\n"); },
          onToolProgress: (msg) => { appendStreamContent(msg + "\n"); },
          onToolResult: (_data) => {},
          onSkillStart: (skillName) => {
            setStreamingSkill(skillName);
            appendStreamContent(`🔧 正在运行 **${skillName}**...\n\n`);
          },
          onSkillDone: (_skillName) => { setStreamingSkill(null); },
          onError: (error) => { appendStreamContent(`\n\n❌ 错误: ${error}`); },
          onDone: () => {
            setStreaming(false);
            abortRef.current = null;
          },
        },
        controller.signal
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      appendStreamContent(`\n\n❌ 连接失败: ${String(error)}`);
      setStreaming(false);
      abortRef.current = null;
    }
  }, [input, isStreaming, currentSessionId, setStreaming, appendStreamContent, setStreamingSkill, addMessage, stopStreaming, createLocalSession]);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="border-t border-border-thin bg-cream/80 backdrop-blur-sm">
      <SkillBar />
      <div className="flex items-end gap-2.5 px-4 py-3">
        <div className="flex-1 relative">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isStreaming
                ? "AI 正在回复中..."
                : "输入消息，Enter 发送，Shift+Enter 换行"
            }
            rows={1}
            className="w-full resize-none rounded-xl border border-border-strong
                       bg-card px-4 py-2.5 text-sm
                       placeholder:text-text-muted
                       focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent
                       transition-all duration-200
                       shadow-sm"
          />
        </div>

        {isStreaming ? (
          <button
            onClick={handleSend}
            title="停止生成"
            className="shrink-0 w-10 h-10 flex items-center justify-center rounded-xl
                       bg-danger text-white hover:bg-danger/90
                       transition-all duration-200 shadow-sm hover:shadow-md
                       animate-pulse"
          >
            <Square className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            onClick={handleSend}
            disabled={!input.trim()}
            title="发送 (Enter)"
            className="shrink-0 w-10 h-10 flex items-center justify-center rounded-xl
                       bg-accent text-white hover:bg-accent-dim
                       disabled:opacity-30 disabled:cursor-not-allowed
                       transition-all duration-200 shadow-sm hover:shadow-md
                       active:scale-95"
          >
            <Send className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
