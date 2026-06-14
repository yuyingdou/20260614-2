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
  Search,
  Palette,
  Monitor,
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
          {activePanelView === "teardown" && (
            <>
              <div className="w-6 h-6 rounded-md bg-info-bg flex items-center justify-center">
                <Search className="w-3.5 h-3.5 text-info" />
              </div>
              产品拆解
            </>
          )}
          {activePanelView === "prototype" && (
            <>
              <div className="w-6 h-6 rounded-md bg-accent-bg flex items-center justify-center">
                <Palette className="w-3.5 h-3.5 text-accent" />
              </div>
              画书设计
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
        {activePanelView === "teardown" && (
          <TeardownDetail />
        )}
        {activePanelView === "prototype" && (
          <PrototypeDetail />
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

const PRD_MODULES: Array<{ filename: string; title: string; exists?: boolean }> = [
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
  const modules: Array<{ filename: string; title: string; exists?: boolean }> = (
    Array.isArray(data?.modules) ? data.modules as Array<{ filename: string; title: string; exists?: boolean }> : PRD_MODULES
  );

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

/* ── Teardown Detail ── */

const TEARDOWN_LAYERS = [
  { key: "init", name: "初始化", desc: "确认产品与拆解意图" },
  { key: "market", name: "市场层", desc: "赛道规模、竞争格局、技术成熟度" },
  { key: "business", name: "商业层", desc: "定位、商业模式、护城河" },
  { key: "user", name: "用户层", desc: "功能体验、评测打分、流程梳理" },
  { key: "tech", name: "技术层", desc: "架构类型、Agent拆解、上下文Schema" },
  { key: "model", name: "模型层", desc: "模型选型、路由逻辑、依赖度分析" },
  { key: "foundation", name: "基础层", desc: "知识库、数据资产、飞轮分析" },
  { key: "summary", name: "汇总", desc: "架构总览、针对性输出" },
];

function TeardownDetail() {
  return (
    <div className="animate-fade-in space-y-4">
      <div className="bg-cream rounded-xl p-4 border border-border-thin">
        <h4 className="text-xs font-semibold text-text-primary mb-2 flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-accent" />
          六层拆解框架
        </h4>
        <p className="text-xs text-text-secondary leading-relaxed mb-3">
          AI产品逆向工程拆解引擎，按市场→商业→用户→技术→模型→基础六层系统性还原产品架构。
        </p>
      </div>

      <div className="space-y-1">
        {TEARDOWN_LAYERS.map((layer, idx) => (
          <div
            key={layer.key}
            className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-cream transition-colors group"
          >
            <span className="w-6 h-6 rounded-md bg-card border border-border-thin flex items-center justify-center text-[10px] font-semibold text-text-muted group-hover:bg-accent-bg group-hover:text-accent group-hover:border-accent/30 transition-all">
              {idx}
            </span>
            <div className="flex-1 min-w-0">
              <span className="text-xs font-medium text-text-primary">{layer.name}</span>
              <span className="text-[10px] text-text-muted ml-2">{layer.desc}</span>
            </div>
            <div className="w-2 h-2 rounded-full bg-cream group-hover:bg-accent/30 transition-colors" />
          </div>
        ))}
      </div>

      <div className="pt-3 border-t border-border-thin">
        <p className="text-[10px] text-text-muted leading-relaxed">
          💡 提示：在聊天中输入&ldquo;帮我拆解[产品名]&rdquo;即可开始。每完成一层会自动保存文档到文件管理面板。
        </p>
      </div>
    </div>
  );
}

/* ── Prototype Detail ── */

const DESIGN_DIRECTIONS_LIST = [
  { key: "minimal", name: "极简克制", desc: "大量留白、单一accent色、衬线display字体", colors: "暖白底+深棕+琥珀" },
  { key: "tech", name: "技术现代", desc: "深色主题、几何无衬线、高对比度", colors: "深灰底+青绿+白字" },
  { key: "warm", name: "温暖人文", desc: "奶油色调、圆润边角、杂志排版感", colors: "奶油底+棕褐+橙" },
  { key: "enterprise", name: "企业专业", desc: "白底深蓝、清晰网格、数据驱动", colors: "白底+深蓝+亮蓝" },
];

function PrototypeDetail() {
  return (
    <div className="animate-fade-in space-y-4">
      <div className="bg-accent-bg/40 rounded-xl p-4 border border-accent/20">
        <h4 className="text-xs font-semibold text-text-primary mb-2 flex items-center gap-2">
          <Palette className="w-3.5 h-3.5 text-accent" />
          画书设计原型引擎
        </h4>
        <p className="text-xs text-text-secondary leading-relaxed mb-3">
          从PRD文档或需求描述出发，生成高保真HTML产品原型。支持4种设计方向、交互Demo和设计变体探索。
        </p>
      </div>

      {/* Design Directions */}
      <div>
        <h4 className="text-[10px] text-text-muted mb-2.5 uppercase tracking-[0.06em] font-semibold px-1">
          设计方向
        </h4>
        <div className="space-y-1.5">
          {DESIGN_DIRECTIONS_LIST.map((dir) => (
            <div
              key={dir.key}
              className="flex items-start gap-3 px-3 py-2.5 rounded-lg hover:bg-cream transition-colors group"
            >
              <div className="w-8 h-8 rounded-lg bg-card border border-border-thin flex items-center justify-center shrink-0 mt-0.5">
                <Monitor className="w-4 h-4 text-text-muted group-hover:text-accent transition-colors" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-text-primary">{dir.name}</span>
                  <span className="text-[9px] text-text-muted bg-cream px-1.5 py-0.5 rounded-full">
                    {dir.colors}
                  </span>
                </div>
                <span className="text-[10px] text-text-muted leading-relaxed">{dir.desc}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Workflow */}
      <div className="bg-cream rounded-xl p-4 border border-border-thin">
        <h4 className="text-xs font-semibold text-text-primary mb-2.5">使用流程</h4>
        <div className="space-y-2">
          <div className="flex items-start gap-2.5">
            <span className="w-5 h-5 rounded-full bg-accent text-white text-[10px] flex items-center justify-center shrink-0 font-semibold">1</span>
            <div>
              <span className="text-[11px] font-medium text-text-primary">上传或粘贴PRD</span>
              <p className="text-[10px] text-text-muted">支持 .md / .txt 格式的需求文档</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <span className="w-5 h-5 rounded-full bg-accent text-white text-[10px] flex items-center justify-center shrink-0 font-semibold">2</span>
            <div>
              <span className="text-[11px] font-medium text-text-primary">选择设计方向</span>
              <p className="text-[10px] text-text-muted">从4种预设风格中选择，或描述你想要的风格</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <span className="w-5 h-5 rounded-full bg-accent text-white text-[10px] flex items-center justify-center shrink-0 font-semibold">3</span>
            <div>
              <span className="text-[11px] font-medium text-text-primary">生成HTML原型</span>
              <p className="text-[10px] text-text-muted">LLM生成完整的HTML文件，含Mermaid架构图和交互</p>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <span className="w-5 h-5 rounded-full bg-accent text-white text-[10px] flex items-center justify-center shrink-0 font-semibold">4</span>
            <div>
              <span className="text-[11px] font-medium text-text-primary">预览与迭代</span>
              <p className="text-[10px] text-text-muted">在聊天中iframe预览，提修改意见，迭代到满意</p>
            </div>
          </div>
        </div>
      </div>

      <div className="pt-3 border-t border-border-thin">
        <p className="text-[10px] text-text-muted leading-relaxed">
          💡 提示：在聊天中输入&ldquo;帮我把这个PRD生成原型&rdquo;或&ldquo;做个XX产品的原型&rdquo;即可开始。生成的HTML文件可在聊天中预览，也可在文件管理中下载。
        </p>
      </div>
    </div>
  );
}
