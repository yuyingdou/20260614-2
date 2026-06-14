"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  X,
  FileText,
  Download,
  ChevronRight,
  FolderOpen,
  ExternalLink,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import FilePanel from "./FilePanel";

const PLATFORM_LABELS: Record<string, string> = {
  X: "小红书",
  Z: "知乎",
  H: "网页",
  R: "Reddit",
};

export default function WorkPanel() {
  const { activePanelView, panelData, setActivePanel } = useAppStore();

  /* ── Empty state ── */
  if (!activePanelView) {
    return (
      <div className="w-[360px] bg-card border-l border-border-thin flex flex-col h-full shrink-0">
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="text-center text-text-muted">
            <div className="w-12 h-12 rounded-xl bg-cream flex items-center justify-center mx-auto mb-4">
              <FolderOpen className="w-6 h-6 opacity-30" />
            </div>
            <p className="text-sm font-medium mb-1.5 text-text-secondary">工作面板</p>
            <p className="text-xs leading-relaxed max-w-[200px]">
              对话中生成的结构化产出将在此展示，如洞察报告、来源详情、PRD 文件树等
            </p>
          </div>
        </div>
      </div>
    );
  }

  /* ── Active panel ── */
  return (
    <div className="w-[360px] bg-card border-l border-border-thin flex flex-col h-full shrink-0 panel-slide-in">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border-thin">
        <h3 className="text-sm font-semibold text-text-primary flex items-center gap-2.5">
          {activePanelView === "source" && (
            <>
              <div className="w-6 h-6 rounded-md bg-info-bg flex items-center justify-center">
                <ExternalLink className="w-3.5 h-3.5 text-info" />
              </div>
              来源详情
            </>
          )}
          {activePanelView === "insight" && (
            <>
              <div className="w-6 h-6 rounded-md bg-accent-bg flex items-center justify-center">
                <FileText className="w-3.5 h-3.5 text-accent" />
              </div>
              洞察报告
            </>
          )}
          {activePanelView === "prd-tree" && (
            <>
              <div className="w-6 h-6 rounded-md bg-success-bg flex items-center justify-center">
                <FileText className="w-3.5 h-3.5 text-success" />
              </div>
              PRD 文件树
            </>
          )}
          {activePanelView === "files" && (
            <>
              <div className="w-6 h-6 rounded-md bg-accent-bg flex items-center justify-center">
                <FolderOpen className="w-3.5 h-3.5 text-accent" />
              </div>
              文件管理
            </>
          )}
        </h3>
        <button
          onClick={() => setActivePanel(null)}
          className="text-text-muted hover:text-text-primary p-1 rounded-md hover:bg-cream transition-all duration-200"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {activePanelView === "source" && panelData && (
          <SourceDetail source={panelData} />
        )}
        {activePanelView === "insight" && panelData && (
          <InsightDetail data={panelData} />
        )}
        {activePanelView === "prd-tree" && panelData && (
          <PrdTreeDetail data={panelData} />
        )}
        {activePanelView === "files" && (
          <div className="-m-4 h-[calc(100%+2rem)]">
            <FilePanel />
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Source Detail ── */

function SourceDetail({ source }: { source: Record<string, string> }) {
  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold",
            source.platform === "X"
              ? "bg-danger-bg text-danger"
              : source.platform === "Z"
              ? "bg-info-bg text-info"
              : "bg-accent-bg text-accent-dim"
          )}
        >
          {PLATFORM_LABELS[source.platform] || "来源"} · {source.id}
        </span>
      </div>

      <div>
        <h4 className="text-[10px] text-text-muted mb-1.5 uppercase tracking-[0.06em] font-semibold">标题</h4>
        <p className="text-sm text-text-primary font-medium leading-relaxed">{source.title}</p>
      </div>

      <div>
        <h4 className="text-[10px] text-text-muted mb-1.5 uppercase tracking-[0.06em] font-semibold">原文片段</h4>
        <div className="text-sm text-text-secondary leading-relaxed bg-cream rounded-lg p-3.5 border border-border-thin">
          {source.snippet}
        </div>
      </div>

      {source.url && (
        <a
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm text-accent hover:text-accent-dim font-medium transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          跳转原文
        </a>
      )}

      {source.collected_at && (
        <div>
          <h4 className="text-[10px] text-text-muted mb-1 uppercase tracking-[0.06em] font-semibold">采集时间</h4>
          <p className="text-xs text-text-secondary">
            {new Date(source.collected_at).toLocaleString("zh-CN")}
          </p>
        </div>
      )}
    </div>
  );
}

/* ── Insight Detail ── */

function InsightDetail({ data }: { data: string | Record<string, unknown> }) {
  return (
    <div className="animate-fade-in">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {typeof data === "string" ? data : JSON.stringify(data, null, 2)}
      </ReactMarkdown>
    </div>
  );
}

/* ── PRD Tree Detail ── */

const PRD_MODULES = [
  { filename: "README.md", title: "文件清单与一致性报告" },
  { filename: "01_背景与目标.md", title: "一、背景与目标" },
  { filename: "02_需求描述.md", title: "二、需求描述" },
  { filename: "03_业务流程图.md", title: "三、业务流程图" },
  { filename: "04_系统流程图.md", title: "四、系统流程图" },
  { filename: "05_模型选型.md", title: "五、模型选型" },
  { filename: "06_Prompt工程设计.md", title: "六、Prompt工程设计" },
  { filename: "07_训练数据集.md", title: "七、训练数据集" },
  { filename: "08_评测体系.md", title: "八、评测体系" },
  { filename: "09_效果保障与稳定性策略.md", title: "九、效果保障与稳定性策略" },
  { filename: "10_AI专项风险清单.md", title: "十、AI专项风险清单" },
  { filename: "11_附录.md", title: "十一、附录" },
];

function PrdTreeDetail({ data }: { data: Record<string, unknown> }) {
  const productName = String(data?.product_name || "产品名称");
  const modules = (Array.isArray(data?.modules) ? data.modules : PRD_MODULES) as typeof PRD_MODULES;

  return (
    <div className="animate-fade-in space-y-1">
      <div className="flex items-center gap-2 text-sm font-semibold text-text-primary mb-3 px-1.5">
        <FolderOpen className="w-4 h-4 text-accent" />
        PRD_{productName}/
      </div>

      {modules.map((mod) => (
        <button
          key={mod.filename}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-sm
                     hover:bg-cream text-text-secondary hover:text-text-primary
                     transition-all duration-200 group"
        >
          <ChevronRight className="w-3.5 h-3.5 text-text-muted group-hover:text-accent transition-colors" />
          <FileText className="w-3.5 h-3.5 text-text-muted" />
          <span className="flex-1 text-xs">{mod.title || mod.filename}</span>
          {mod.exists !== undefined && (
            <span
              className={cn(
                "text-[10px] px-1.5 py-0.5 rounded-full font-medium",
                mod.exists
                  ? "bg-success-bg text-success"
                  : "bg-cream text-text-muted"
              )}
            >
              {mod.exists ? "已生成" : "待生成"}
            </span>
          )}
        </button>
      ))}

      <div className="pt-4 mt-4 border-t border-border-thin">
        <button
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5
                     bg-accent text-white text-sm rounded-lg hover:bg-accent-dim
                     transition-all duration-200 font-medium shadow-sm hover:shadow-md
                     active:scale-[0.98]"
        >
          <Download className="w-4 h-4" />
          下载 ZIP 包
        </button>
      </div>
    </div>
  );
}
