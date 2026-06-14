"use client";

import { useEffect, useState } from "react";
import {
  FileText,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  Download,
  Trash2,
  RefreshCw,
  Clock,
  Eye,
  Send,
  Monitor,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useAppStore } from "@/lib/store";
import {
  fetchDocuments,
  fetchDocumentContent,
  deleteDocument,
  pushDocumentToFeishu,
  type DocumentItem,
  type CategoryInfo,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import MermaidRenderer, { parseMermaidSegments } from "@/components/chat/MermaidRenderer";

const CATEGORY_ICONS: Record<string, string> = {
  prd: "📄",
  insight: "📊",
  teardown: "🔍",
  prototype: "🎨",
  general: "📁",
};

export default function FilePanel() {
  const {
    documents,
    documentCategories,
    selectedDocContent,
    setDocuments,
    setDocumentCategories,
    setSelectedDocContent,
  } = useAppStore();

  const [loading, setLoading] = useState(false);
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);
  const [docContentLoading, setDocContentLoading] = useState(false);

  useEffect(() => {
    loadDocuments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadDocuments = async () => {
    setLoading(true);
    try {
      const data = await fetchDocuments();
      setDocuments(data.documents);
      setDocumentCategories(data.categories);
    } catch {}
    setLoading(false);
  };

  const handleCategoryClick = (key: string) => {
    setExpandedCategory(expandedCategory === key ? null : key);
    setSelectedDoc(null);
    setSelectedDocContent(null);
  };

  const handleDocClick = async (doc: DocumentItem) => {
    setSelectedDoc(doc);
    setDocContentLoading(true);
    try {
      const data = await fetchDocumentContent(doc.id);
      setSelectedDocContent(data.content);
    } catch {
      setSelectedDocContent("无法加载文档内容");
    }
    setDocContentLoading(false);
  };

  const handleDelete = async (e: React.MouseEvent, doc: DocumentItem) => {
    e.stopPropagation();
    try {
      await deleteDocument(doc.id);
      if (selectedDoc?.id === doc.id) {
        setSelectedDoc(null);
        setSelectedDocContent(null);
      }
      loadDocuments();
    } catch {}
  };

  const handleDownload = (doc: DocumentItem) => {
    fetchDocumentContent(doc.id).then((data) => {
      if (data.content) {
        const blob = new Blob([data.content], {
          type: data.ext === ".html" ? "text/html" : "text/markdown",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = doc.filename;
        a.click();
        URL.revokeObjectURL(url);
      }
    });
  };

  const categories = Object.values(documentCategories);

  return (
    <div className="w-full h-full flex flex-col bg-card">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border-thin shrink-0">
        <h3 className="text-sm font-semibold text-text-primary flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-md bg-accent-bg flex items-center justify-center">
            <FolderOpen className="w-3.5 h-3.5 text-accent" />
          </div>
          文件管理
        </h3>
        <button
          onClick={loadDocuments}
          disabled={loading}
          className="text-text-muted hover:text-text-primary p-1 rounded-md hover:bg-cream transition-all duration-200"
          title="刷新"
        >
          <RefreshCw className={cn("w-4 h-4", loading && "animate-spin")} />
        </button>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left: File tree */}
        <div className="w-[55%] overflow-y-auto border-r border-border-thin/60">
          {loading ? (
            <div className="p-4 text-xs text-text-muted text-center">加载中...</div>
          ) : categories.length === 0 ? (
            <div className="p-6 text-center">
              <div className="w-10 h-10 rounded-xl bg-cream flex items-center justify-center mx-auto mb-3">
                <FolderOpen className="w-5 h-5 text-text-muted opacity-40" />
              </div>
              <p className="text-xs text-text-muted">暂无文档</p>
              <p className="text-[10px] text-text-muted mt-1.5 max-w-[180px] mx-auto leading-relaxed">
                使用洞察矿工、PRD写作者、产品拆解或画书设计生成文档后会自动出现在这里
              </p>
            </div>
          ) : (
            <div className="py-1.5">
              {categories.map((cat: CategoryInfo) => {
                const catDocs = documents.filter((d) => d.category === cat.key);
                const isExpanded = expandedCategory === cat.key;
                return (
                  <div key={cat.key}>
                    {/* Category header */}
                    <button
                      onClick={() => handleCategoryClick(cat.key)}
                      className={cn(
                        "w-full flex items-center gap-2.5 px-3 py-2 text-left transition-all duration-200",
                        isExpanded
                          ? "bg-accent-bg/50 text-accent"
                          : "hover:bg-cream text-text-secondary"
                      )}
                    >
                      <span className="text-base">{CATEGORY_ICONS[cat.key] || "📁"}</span>
                      <span className="flex-1 font-semibold text-[11.5px]">{cat.name}</span>
                      <span className="text-[10px] bg-cream text-text-muted px-1.5 py-0.5 rounded-full font-medium">
                        {cat.count}
                      </span>
                      {isExpanded ? (
                        <ChevronDown className="w-3 h-3 text-text-muted" />
                      ) : (
                        <ChevronRight className="w-3 h-3 text-text-muted" />
                      )}
                    </button>

                    {/* Document list */}
                    {isExpanded && (
                      <div className="bg-cream/50">
                        {catDocs.length === 0 ? (
                          <p className="px-8 py-3 text-xs text-text-muted">此分类下暂无文档</p>
                        ) : (
                          catDocs.map((doc: DocumentItem) => (
                            <button
                              key={doc.id}
                              onClick={() => handleDocClick(doc)}
                              className={cn(
                                "w-full flex items-center gap-2 pl-9 pr-2 py-2 text-left transition-all duration-200 group",
                                selectedDoc?.id === doc.id
                                  ? "bg-accent-bg/40 text-accent"
                                  : "hover:bg-cream text-text-secondary"
                              )}
                            >
                              <FileText className="w-3 h-3 shrink-0 opacity-50" />
                              <span className="flex-1 truncate text-[11.5px]">{doc.filename}</span>
                              <span className="text-[10px] text-text-muted shrink-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                <Clock className="w-2.5 h-2.5" />
                                {new Date(doc.updated_at).toLocaleDateString("zh-CN", {
                                  month: "short",
                                  day: "numeric",
                                })}
                              </span>
                              <Trash2
                                className="w-3 h-3 opacity-0 group-hover:opacity-100 text-text-muted hover:text-danger shrink-0 ml-0.5 transition-all"
                                onClick={(e) => handleDelete(e, doc)}
                              />
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Document preview */}
        <div className="flex-1 overflow-y-auto">
          {!selectedDoc ? (
            <div className="h-full flex items-center justify-center p-4">
              <div className="text-center text-text-muted">
                <Eye className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p className="text-xs">选择左侧文件查看内容</p>
              </div>
            </div>
          ) : docContentLoading ? (
            <div className="p-4 text-xs text-text-muted text-center">加载中...</div>
          ) : selectedDocContent !== null ? (
            <div className="p-3">
              {/* Doc header */}
              <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-border-thin">
                <span className="text-[11px] font-semibold text-text-primary truncate flex-1 mr-2">
                  {selectedDoc.filename}
                </span>
                <div className="flex items-center gap-2">
                  {/* Open prototype button — only for HTML files */}
                  {selectedDocContent && (selectedDoc.id.endsWith(".html") || selectedDoc.category === "prototype") && (
                    <button
                      onClick={() => {
                        const blob = new Blob([selectedDocContent], { type: "text/html" });
                        const url = URL.createObjectURL(blob);
                        window.open(url, "_blank");
                        setTimeout(() => URL.revokeObjectURL(url), 2000);
                      }}
                      className="text-[11px] text-accent hover:text-accent-dim flex items-center gap-1 shrink-0 font-medium transition-colors"
                      title="在新窗口打开HTML原型"
                    >
                      <Monitor className="w-3 h-3" />
                      打开原型
                    </button>
                  )}
                  <button
                    onClick={async () => {
                      try {
                        const result = await pushDocumentToFeishu(selectedDoc.id);
                        if (result.url) window.open(result.url, "_blank");
                      } catch {
                        alert("推送飞书失败");
                      }
                    }}
                    className="text-[11px] text-accent hover:text-accent-dim flex items-center gap-1 shrink-0 font-medium transition-colors"
                  >
                    <Send className="w-3 h-3" />
                    推送到飞书
                  </button>
                  <button
                    onClick={() => handleDownload(selectedDoc)}
                    className="text-[11px] text-text-secondary hover:text-text-primary flex items-center gap-1 shrink-0 font-medium transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    下载
                  </button>
                </div>
              </div>
              {/* Content: live preview for HTML prototypes, markdown for others */}
              <div className="text-xs">
                {selectedDocContent && (selectedDoc.id.endsWith(".html") || selectedDoc.category === "prototype") ? (
                  <div className="rounded-lg overflow-hidden border border-border-thin shadow-sm">
                    <div className="bg-cream px-3 py-1.5 border-b border-border-thin flex items-center gap-2">
                      <Monitor className="w-3 h-3 text-accent" />
                      <span className="text-[10px] text-text-secondary font-medium">原型预览</span>
                      <span className="text-[9px] text-text-muted ml-auto">缩放: {selectedDoc.filename}</span>
                    </div>
                    <iframe
                      srcDoc={selectedDocContent}
                      className="w-full border-0 bg-white"
                      style={{ minHeight: "500px", height: "70vh" }}
                      sandbox="allow-scripts allow-same-origin"
                      title={selectedDoc.filename}
                    />
                  </div>
                ) : (
                  <div className="markdown-body">
                    <DocumentContentRenderer content={selectedDocContent || ""} />
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ── Document content renderer with Mermaid support ── */

function DocumentContentRenderer({ content }: { content: string }) {
  const segments = parseMermaidSegments(content);

  // Simple markdown-only render path (no mermaid blocks)
  if (segments.length === 1 && segments[0].type === "markdown") {
    return (
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    );
  }

  // Mixed markdown + mermaid: render each segment
  return (
    <>
      {segments.map((seg, i) => {
        if (seg.type === "mermaid") {
          return <MermaidRenderer key={i} code={seg.content} />;
        }
        if (seg.content.trim()) {
          return (
            <div key={i}>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{seg.content}</ReactMarkdown>
            </div>
          );
        }
        return null;
      })}
    </>
  );
}
