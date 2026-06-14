"use client";

import { useState, useRef, useEffect, useCallback, KeyboardEvent } from "react";
import { Send, Square, Upload } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { sendMessage, createSession, uploadPrdAndGenerate } from "@/lib/api";
import SkillBar from "./SkillBar";

export default function ChatInput() {
  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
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
    lastClickedSkill,
    lastClickedSkillTrigger,
    setLastClickedSkill,
  } = useAppStore();

  // Sync input when a skill is clicked from SkillBar
  useEffect(() => {
    if (lastClickedSkillTrigger) {
      setInput(lastClickedSkillTrigger);
      setTimeout(() => textareaRef.current?.focus(), 0);
    }
  }, [lastClickedSkillTrigger]);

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
    setLastClickedSkill(null); // Clear skill hint after sending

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

  // ── PRD file upload → auto-generate prototype ──
  const handleFileSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input so user can re-upload same file
    if (fileInputRef.current) fileInputRef.current.value = "";

    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ext || !["md", "txt", "markdown"].includes(ext)) {
      appendStreamContent("⚠️ 请上传 .md 或 .txt 格式的PRD文档\n");
      return;
    }

    let sessionId = currentSessionId;
    if (!sessionId) {
      try {
        const session = await createSession("新对话 - PRD原型");
        sessionId = session.id as string;
        const state = useAppStore.getState();
        state.setSessions([session, ...state.sessions]);
        state.setCurrentSession(sessionId as string);
      } catch {
        sessionId = createLocalSession();
      }
    }

    // Add user message showing the upload
    const userMsg = {
      id: `msg_${Date.now()}`,
      session_id: sessionId,
      role: "user" as const,
      content: `📎 上传PRD文档并生成原型: ${file.name}`,
      sources: [],
      created_at: new Date().toISOString(),
    };
    addMessage(userMsg);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await uploadPrdAndGenerate(
        file,
        sessionId,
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
      appendStreamContent(`\n\n❌ 原型生成失败: ${String(error)}`);
      setStreaming(false);
      abortRef.current = null;
    }
  }, [currentSessionId, addMessage, appendStreamContent, setStreaming, setStreamingSkill, createLocalSession]);

  return (
    <div className="border-t border-border-thin bg-cream/80 backdrop-blur-sm">
      <SkillBar />

      {/* Skill hint — only when a skill is selected, not during streaming */}
      {lastClickedSkill === "huashu-design" && !isStreaming && (
        <div className="px-4 py-2.5 bg-accent-bg/30 border-b border-accent/10 animate-fade-in">
          <div className="flex items-start gap-2.5">
            <span className="text-base shrink-0 mt-0.5">💡</span>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-accent-dim mb-1.5">
                画书设计 — 我能怎么给你生成原型？
              </p>
              <div className="grid grid-cols-3 gap-2 text-[10px] text-text-secondary leading-relaxed">
                <div className="bg-card rounded-lg px-2.5 py-2 border border-border-thin/60">
                  <span className="font-semibold text-text-primary">📄 上传PRD文档</span>
                  <p className="mt-0.5">点击左侧 📎 按钮上传 .md/.txt 格式的PRD，自动生成HTML原型</p>
                </div>
                <div className="bg-card rounded-lg px-2.5 py-2 border border-border-thin/60">
                  <span className="font-semibold text-text-primary">✏️ 口述需求</span>
                  <p className="mt-0.5">直接描述产品功能、页面结构、用户流程，我会帮你生成</p>
                </div>
                <div className="bg-card rounded-lg px-2.5 py-2 border border-border-thin/60">
                  <span className="font-semibold text-text-primary">🎨 指定设计方向</span>
                  <p className="mt-0.5">可选：极简/科技/温暖/企业风格，也可以描述你想要的视觉感觉</p>
                </div>
              </div>
              <button
                onClick={() => setLastClickedSkill(null)}
                className="mt-2 text-[10px] text-text-muted hover:text-text-secondary transition-colors"
              >
                关闭提示 ✕
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-end gap-2.5 px-4 py-3">
        {/* PRD Upload button */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".md,.txt,.markdown"
          onChange={handleFileSelect}
          className="hidden"
          id="prd-file-upload"
        />
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={isStreaming}
          title="上传PRD文档并生成原型"
          className="shrink-0 w-10 h-10 flex items-center justify-center rounded-xl
                     bg-bg-cream text-text-muted hover:text-accent hover:bg-accent-bg
                     border border-border-thin hover:border-accent/30
                     disabled:opacity-30 disabled:cursor-not-allowed
                     transition-all duration-200"
        >
          <Upload className="w-4 h-4" />
        </button>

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
