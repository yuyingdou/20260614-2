"use client";

import { useEffect, useRef, useState } from "react";
import mermaid from "mermaid";

// Initialize mermaid once
let mermaidInitialized = false;
function initMermaid() {
  if (mermaidInitialized) return;
  mermaid.initialize({
    startOnLoad: false,
    theme: "base",
    themeVariables: {
      // Warm cream/amber palette matching the PM Workbench UI
      primaryColor: "#fdf3ea",       // accent-bg — warm cream
      primaryTextColor: "#2d2420",   // text-primary — dark brown
      primaryBorderColor: "#c8703e", // accent — amber
      lineColor: "#c8703e",          // accent — amber lines
      secondaryColor: "#faf7f2",     // bg-cream — lighter cream
      tertiaryColor: "#f5f0e8",      // bg-paper — warm paper
      background: "#fffdf9",         // bg-card — off-white
      mainBkg: "#fdf3ea",            // accent-bg — warm cream
      nodeBorder: "#d5cdc0",         // border-strong — warm gray
      clusterBkg: "#faf7f2",         // bg-cream
      clusterBorder: "#e8e2d8",      // border-thin
      titleColor: "#2d2420",         // text-primary
      edgeLabelBackground: "#fffdf9",// bg-card
      nodeTextColor: "#2d2420",      // text-primary
      fontSize: "14px",
    },
    flowchart: {
      htmlLabels: true,
      curve: "basis",
      padding: 20,
      nodeSpacing: 50,
      rankSpacing: 50,
    },
    sequence: {
      diagramMarginX: 50,
      diagramMarginY: 10,
      actorMargin: 50,
      width: 150,
      height: 65,
      boxMargin: 10,
      boxTextMargin: 5,
      noteMargin: 10,
      messageMargin: 35,
      mirrorActors: true,
      useMaxWidth: true,
    },
    state: {
      dividerMargin: 10,
      sizeUnit: 5,
      padding: 8,
      textHeight: 10,
      titleShift: -15,
    },
  });
  mermaidInitialized = true;
}

interface MermaidRendererProps {
  code: string;
  className?: string;
}

export default function MermaidRenderer({ code, className = "" }: MermaidRendererProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    initMermaid();

    const renderDiagram = async () => {
      if (!code.trim()) return;

      try {
        const id = `mermaid-${Math.random().toString(36).substring(2, 9)}`;
        const { svg: renderedSvg } = await mermaid.render(id, code.trim());
        setSvg(renderedSvg);
        setError(null);
      } catch (err: any) {
        console.warn("Mermaid render error:", err.message);
        setError(err.message || "Diagram render failed");
        setSvg(null);
      }
    };

    renderDiagram();
  }, [code]);

  if (error) {
    return (
      <div className="my-4 rounded-xl border border-danger/30 bg-danger-bg/50 p-4">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-xs font-semibold text-danger uppercase tracking-wider">
            图表渲染
          </span>
          <span className="text-[10px] text-danger/70">渲染错误</span>
        </div>
        <div className="text-xs text-danger/80 font-mono mb-3">{error}</div>
        <details>
          <summary className="text-[10px] text-text-muted cursor-pointer hover:text-text-secondary">
            查看源码
          </summary>
          <pre className="mt-2 text-[11px] text-text-secondary bg-bg-cream rounded-lg p-3 overflow-x-auto border border-border-thin">
            <code>{code}</code>
          </pre>
        </details>
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="my-4 rounded-xl border border-border-thin bg-cream p-6 flex items-center justify-center">
        <div className="flex items-center gap-2 text-text-muted text-sm">
          <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          渲染图表中...
        </div>
      </div>
    );
  }

  return (
    <div className={`my-4 rounded-xl border border-border-thin bg-bg-card overflow-hidden shadow-sm ${className}`}>
      {/* Header bar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border-thin bg-cream/50">
        <div className="flex items-center gap-2">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#c8703e" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="3" />
            <line x1="7" y1="8" x2="17" y2="8" />
            <line x1="7" y1="12" x2="17" y2="12" />
            <line x1="7" y1="16" x2="12" y2="16" />
          </svg>
          <span className="text-[10px] font-semibold text-text-secondary uppercase tracking-wider">
            架构图
          </span>
        </div>
        <button
          onClick={() => {
            const el = containerRef.current?.querySelector(".mermaid-svg-container") as HTMLElement;
            if (el) {
              el.style.maxHeight = el.style.maxHeight === "none" ? "600px" : "none";
            }
          }}
          className="text-[10px] text-text-muted hover:text-accent transition-colors"
          title="展开/收起"
        >
          展开
        </button>
      </div>

      {/* SVG container */}
      <div
        ref={containerRef}
        className="mermaid-svg-container p-4 flex justify-center overflow-auto bg-white/50"
        style={{ maxHeight: "600px" }}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
}

/**
 * Helper to extract mermaid code blocks from markdown and return
 * segments that can be rendered with alternating markdown/mermaid.
 */
export interface MarkdownSegment {
  type: "markdown" | "mermaid";
  content: string;
}

export function parseMermaidSegments(markdown: string): MarkdownSegment[] {
  const segments: MarkdownSegment[] = [];
  const mermaidRegex = /```mermaid\n([\s\S]*?)```/g;

  let lastIndex = 0;
  let match;

  while ((match = mermaidRegex.exec(markdown)) !== null) {
    // Push markdown before this mermaid block
    if (match.index > lastIndex) {
      segments.push({
        type: "markdown",
        content: markdown.slice(lastIndex, match.index),
      });
    }
    // Push the mermaid block
    segments.push({
      type: "mermaid",
      content: match[1].trim(),
    });
    lastIndex = match.index + match[0].length;
  }

  // Push remaining markdown
  if (lastIndex < markdown.length) {
    segments.push({
      type: "markdown",
      content: markdown.slice(lastIndex),
    });
  }

  return segments;
}
