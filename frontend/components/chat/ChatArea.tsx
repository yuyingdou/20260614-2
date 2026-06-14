"use client";

import { useEffect, useRef } from "react";
import { useAppStore } from "@/lib/store";
import MessageBubble, { isHtmlDocument } from "./MessageBubble";
import ChatInput from "./ChatInput";
import { MessageSquare, Sparkles, Pickaxe, FileText } from "lucide-react";

export default function ChatArea() {
  const {
    messages,
    currentSessionId,
    isStreaming,
    streamingContent,
  } = useAppStore();

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent]);

  /* ── Empty state ── */
  if (!currentSessionId) {
    return (
      <div className="flex-1 flex flex-col bg-cream">
        <div className="flex-1 flex items-center justify-center px-8">
          <div className="text-center max-w-lg">
            {/* Logo mark */}
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-accent to-accent-dim
                          flex items-center justify-center mx-auto mb-6 shadow-glow">
              <Sparkles className="w-7 h-7 text-white" />
            </div>

            <h2 className="text-xl font-bold text-text-primary mb-1 tracking-tight">
              AI 产品经理工作台
            </h2>
            <p className="text-sm text-text-muted mb-10 leading-relaxed">
              从灵感发现到 PRD 生成，覆盖产品经理完整工作流
            </p>

            {/* Feature cards */}
            <div className="grid grid-cols-2 gap-3 text-left">
              <div className="p-4 rounded-xl bg-card border border-border-thin shadow-sm
                            hover:shadow-md hover:border-accent/20 transition-all duration-300 group cursor-default">
                <div className="w-8 h-8 rounded-lg bg-accent-bg flex items-center justify-center mb-3
                              group-hover:scale-105 transition-transform duration-300">
                  <span className="text-base">⛏️</span>
                </div>
                <div className="text-sm font-semibold text-text-primary mb-1">洞察矿工</div>
                <div className="text-xs text-text-muted leading-relaxed">
                  在社交媒体上挖掘用户痛点与产品机会
                </div>
              </div>

              <div className="p-4 rounded-xl bg-card border border-border-thin shadow-sm
                            hover:shadow-md hover:border-accent/20 transition-all duration-300 group cursor-default">
                <div className="w-8 h-8 rounded-lg bg-accent-bg flex items-center justify-center mb-3
                              group-hover:scale-105 transition-transform duration-300">
                  <span className="text-base">📄</span>
                </div>
                <div className="text-sm font-semibold text-text-primary mb-1">PRD 写作者</div>
                <div className="text-xs text-text-muted leading-relaxed">
                  一键生成正式 AI 产品需求文档
                </div>
              </div>
            </div>

            <p className="text-xs text-text-muted mt-8">
              点击左侧 <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-sidebar-surface text-sidebar-muted text-[10px] mx-0.5 font-medium">+</span> 新建对话，开始使用
            </p>
          </div>
        </div>
      </div>
    );
  }

  /* ── Chat view ── */
  return (
    <div className="flex-1 flex flex-col bg-cream min-w-0">
      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-4 py-6 space-y-5">
        {messages.length === 0 && !isStreaming && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center text-text-muted max-w-sm">
              <MessageSquare className="w-10 h-10 mx-auto mb-4 opacity-30" />
              <p className="text-sm font-medium mb-1">发送一条消息开始</p>
              <div className="mt-4 space-y-2 text-xs">
                <p className="bg-card rounded-lg px-4 py-2.5 border border-border-thin shadow-sm
                             text-text-secondary hover:border-accent/20 transition-colors cursor-default">
                  &ldquo;帮我在小红书上挖掘用户对 AI 笔记的痛点&rdquo;
                </p>
                <p className="bg-card rounded-lg px-4 py-2.5 border border-border-thin shadow-sm
                             text-text-secondary hover:border-accent/20 transition-colors cursor-default">
                  &ldquo;帮我写一个 AI 面试助手的产品需求文档&rdquo;
                </p>
              </div>
            </div>
          </div>
        )}

        {messages.map((msg) => {
          const isHtmlMsg = msg.role === "assistant" && isHtmlDocument(msg.content);
          return (
            <div key={msg.id} className={isHtmlMsg ? "-mx-4" : ""}>
              <MessageBubble message={msg} fullWidth={isHtmlMsg} />
            </div>
          );
        })}

        {/* Streaming message */}
        {isStreaming && streamingContent && (
          <MessageBubble
            message={{
              id: "streaming",
              session_id: currentSessionId,
              role: "assistant",
              content: streamingContent,
              sources: [],
              created_at: new Date().toISOString(),
            }}
            isStreaming
          />
        )}

        <div ref={bottomRef} />
      </div>

      <ChatInput />
    </div>
  );
}
