"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Message, useAppStore } from "@/lib/store";
import { renderContentWithSources } from "./SourceIndex";
import MermaidRenderer, { parseMermaidSegments } from "./MermaidRenderer";
import { cn } from "@/lib/utils";
import { Bot, User, ExternalLink, Maximize2, Minimize2, Send, Check, AlertCircle } from "lucide-react";
import { pushContentToFeishu } from "@/lib/api";

interface MessageBubbleProps {
  message: Message;
  isStreaming?: boolean;
  fullWidth?: boolean;
}

/* ── HTML helpers ── */

function extractHtml(content: string): string {
  let html = content.trim();
  const fenceMatch = html.match(/^```(?:html|HTML)\s*\n([\s\S]*?)\n```\s*$/);
  if (fenceMatch) html = fenceMatch[1];
  return html;
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/(?:^|\n)\s*[*.#@][a-zA-Z0-9_\-.*#\s,()[\]:"']+\{[^}]*\}/g, "")
    .replace(/[a-zA-Z0-9_\-.#]+\s*\{[^}]*\}/g, "")
    .replace(/<\/(div|section|article|header|footer|main|nav|h[1-6]|p|li|tr|table|br)[^>]*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/#[0-9a-fA-F]{3,8}\b/g, "")
    .replace(/\b(margin|padding|border|color|background|font|display|flex|grid|width|height|position|top|left|right|bottom|overflow|z-index|opacity|transform|transition|animation|box-shadow|text-align|line-height|max-width|min-width|max-height|min-height)\s*:\s*[^;};]*[;}]?/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\n\s*[;{}]\s*\n/g, "\n")
    .trim();
}

export function isHtmlDocument(content: string): boolean {
  const html = extractHtml(content);
  const trimmed = html.trim();
  return (
    trimmed.startsWith("<!DOCTYPE html>") ||
    trimmed.startsWith("<html") ||
    (trimmed.includes("<html") && trimmed.includes("</html>") && trimmed.length > 500)
  );
}

function looksLikeStreamingHtml(content: string): boolean {
  const trimmed = content.trim();
  if (trimmed.startsWith("<!DOCTYPE") || trimmed.startsWith("<html") ||
      trimmed.startsWith("```html") || trimmed.startsWith("```HTML")) return true;
  if (/<style[\s>]/i.test(trimmed) || /<script[\s>]/i.test(trimmed)) return true;
  if (/<!DOCTYPE|<html|<\/html>/i.test(trimmed)) return true;
  if (trimmed.startsWith("<") && /^<\/?[a-z]+/i.test(trimmed)) return true;
  const tagMatches = trimmed.match(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?\/?>/gi);
  if (tagMatches && tagMatches.length >= 3) return true;
  return false;
}

/* ── HTML Report View ── */

function HtmlReportView({ content }: { content: string }) {
  const html = extractHtml(content);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [pushResult, setPushResult] = useState<string | null>(null);

  const handlePushToFeishu = async () => {
    setPushing(true);
    setPushResult(null);
    try {
      const title = "洞察报告 - " + new Date().toLocaleDateString("zh-CN");
      const result = await pushContentToFeishu(title, html, "html");
      if (result.success && result.url) {
        setPushResult(result.url);
      } else {
        setPushResult("error");
      }
    } catch {
      setPushResult("error");
    }
    setPushing(false);
  };

  const iframeEl = (
    <iframe
      srcDoc={html}
      className="w-full border-0 rounded-b-2xl"
      style={{ minHeight: isFullscreen ? "100vh" : "700px", height: isFullscreen ? "100vh" : "80vh" }}
      sandbox="allow-scripts allow-same-origin"
      title="洞察报告"
    />
  );

  return (
    <>
      {!isFullscreen && (
        <div className="html-report-container rounded-2xl overflow-hidden border border-border-thin shadow-md">
          <div className="flex items-center justify-between bg-card px-4 py-2.5 border-b border-border-thin">
            <span className="text-xs font-semibold text-text-secondary">📄 洞察报告</span>
            <div className="flex items-center gap-2">
              <button
                onClick={handlePushToFeishu}
                disabled={pushing}
                className="flex items-center gap-1.5 text-xs text-accent hover:text-accent-dim font-medium
                         disabled:opacity-40 transition-colors"
              >
                <Send className="w-3 h-3" />
                {pushing ? "推送中..." : pushResult && pushResult !== "error" ? "已推送" : "推送到飞书"}
              </button>
              {pushResult && pushResult !== "error" && (
                <a href={pushResult} target="_blank" rel="noopener noreferrer"
                   className="text-xs text-info hover:underline">打开</a>
              )}
              {pushResult === "error" && (
                <span className="text-xs text-danger">推送失败</span>
              )}
              <button
                onClick={() => setIsFullscreen(true)}
                className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary
                         font-medium transition-colors"
              >
                <Maximize2 className="w-3 h-3" /> 全屏
              </button>
              <button
                onClick={() => {
                  const blob = new Blob([html], { type: "text/html" });
                  const url = URL.createObjectURL(blob);
                  window.open(url, "_blank");
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
                className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary
                         font-medium transition-colors"
              >
                <ExternalLink className="w-3 h-3" /> 新窗口
              </button>
            </div>
          </div>
          {iframeEl}
        </div>
      )}

      {isFullscreen && (
        <div className="fixed inset-0 z-[9999] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl shadow-2xl w-full h-full max-w-[96vw] max-h-[96vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-border-thin shrink-0">
              <span className="text-sm font-semibold text-text-primary">📄 洞察报告 — 全屏预览</span>
              <div className="flex items-center gap-3">
                <button onClick={handlePushToFeishu} disabled={pushing}
                        className="flex items-center gap-1 text-xs text-accent hover:text-accent-dim font-medium disabled:opacity-40">
                  <Send className="w-3 h-3" /> {pushing ? "推送中..." : "推送到飞书"}
                </button>
                <button
                  onClick={() => {
                    const blob = new Blob([html], { type: "text/html" });
                    const url = URL.createObjectURL(blob);
                    window.open(url, "_blank");
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                  className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary font-medium">
                  <ExternalLink className="w-3 h-3" /> 新窗口打开
                </button>
                <button
                  onClick={() => setIsFullscreen(false)}
                  className="flex items-center gap-1 text-xs text-text-muted hover:text-text-primary font-medium">
                  <Minimize2 className="w-3 h-3" /> 收起
                </button>
              </div>
            </div>
            {iframeEl}
          </div>
        </div>
      )}
    </>
  );
}

/* ── Assistant content renderer ── */

function AssistantContent({ content, isStreaming }: { content: string; isStreaming?: boolean }) {
  if (isStreaming && looksLikeStreamingHtml(content)) {
    return (
      <div className="markdown-body typing-cursor">
        <pre className="whitespace-pre-wrap font-mono text-sm text-text-secondary bg-transparent p-0">
          {stripHtmlTags(content)}
        </pre>
      </div>
    );
  }

  if (isStreaming) {
    return (
      <div className="markdown-body typing-cursor">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
      </div>
    );
  }

  if (isHtmlDocument(content)) {
    return <HtmlReportView content={content} />;
  }

  const segments = parseMermaidSegments(content);
  if (segments.length === 1 && segments[0].type === "markdown") {
    return (
      <div className="markdown-body">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
      </div>
    );
  }

  return (
    <div>
      {segments.map((seg, i) => {
        if (seg.type === "mermaid") return <MermaidRenderer key={i} code={seg.content} />;
        if (seg.content.trim()) {
          return (
            <div key={i} className="markdown-body">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{seg.content}</ReactMarkdown>
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

/* ── Message Bubble ── */

export default function MessageBubble({ message, isStreaming, fullWidth }: MessageBubbleProps) {
  const setActivePanel = useAppStore((s) => s.setActivePanel);
  const isUser = message.role === "user";
  const isHtml = !isUser && isHtmlDocument(message.content);
  const isStreamingHtml = !isUser && isStreaming && looksLikeStreamingHtml(message.content);

  const handleSourceClick = (source: any) => {
    setActivePanel("source", source);
  };

  return (
    <div
      className={cn(
        "flex gap-3 message-enter",
        isUser ? "flex-row-reverse" : "flex-row"
      )}
    >
      {/* Avatar */}
      {!fullWidth && (
        <div
          className={cn(
            "w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5",
            isUser
              ? "bg-accent text-white shadow-sm"
              : "bg-card border border-border-thin text-accent shadow-sm"
          )}
        >
          {isUser ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
        </div>
      )}

      {/* Bubble */}
      <div
        className={cn(
          "text-sm leading-relaxed",
          fullWidth ? "w-full" : (isHtml || isStreamingHtml) ? "max-w-[95%]" : "max-w-[78%]",
          isHtml || fullWidth ? "p-0" : "px-4 py-3",
          isUser
            ? "bg-accent text-white rounded-2xl rounded-tr-md shadow-sm"
            : "bg-card border border-border-thin text-text-primary rounded-2xl rounded-tl-md shadow-sm"
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap text-[0.875rem]">{message.content}</p>
        ) : message.sources && message.sources.length > 0 ? (
          <div className={cn(isStreaming && "typing-cursor")}>
            {renderContentWithSources(message.content, message.sources, handleSourceClick)}
          </div>
        ) : (
          <AssistantContent content={message.content} isStreaming={isStreaming} />
        )}

        {/* ── Push-to-Feishu action bar (assistant messages only, not during streaming, not HTML reports) ── */}
        {!isUser && !isStreaming && !isHtml && !isStreamingHtml && message.content.length > 50 && (
          <PushToFeishuBar content={message.content} />
        )}
      </div>
    </div>
  );
}

/* ── Push-to-Feishu inline action ── */

function PushToFeishuBar({ content }: { content: string }) {
  const [status, setStatus] = useState<"idle" | "pushing" | "done" | "error">("idle");
  const [url, setUrl] = useState<string | null>(null);

  const handlePush = async () => {
    setStatus("pushing");
    setUrl(null);
    try {
      const title = (
        (content.match(/^# (.+)/m)?.[1]) ||
        "AI 产品经理工作台 - " + new Date().toLocaleDateString("zh-CN")
      ).slice(0, 80);
      const result = await pushContentToFeishu(title, content, "markdown");
      if (result.success && result.url) {
        setUrl(result.url);
        setStatus("done");
      } else {
        setStatus("error");
      }
    } catch {
      setStatus("error");
    }
  };

  return (
    <div className="mt-2.5 pt-2.5 border-t border-border-thin/60 flex items-center gap-2">
      <button
        onClick={handlePush}
        disabled={status === "pushing"}
        className={cn(
          "flex items-center gap-1 text-[11px] font-medium rounded-md px-2 py-1 transition-all duration-200",
          status === "done"
            ? "bg-success-bg text-success"
            : "text-text-muted hover:text-accent hover:bg-accent-bg"
        )}
      >
        {status === "pushing" ? (
          <Send className="w-3 h-3 animate-pulse" />
        ) : status === "done" ? (
          <Check className="w-3 h-3" />
        ) : status === "error" ? (
          <AlertCircle className="w-3 h-3" />
        ) : (
          <Send className="w-3 h-3" />
        )}
        {status === "pushing" ? "推送中..." : status === "done" ? "已推送" : status === "error" ? "重试" : "推送到飞书"}
      </button>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11px] text-info hover:underline flex items-center gap-1"
        >
          <ExternalLink className="w-2.5 h-2.5" />
          打开飞书文档
        </a>
      )}
      {status === "error" && (
        <span className="text-[10px] text-danger/70">推送失败，点击重试</span>
      )}
    </div>
  );
}
