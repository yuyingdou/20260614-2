"use client";

import { useEffect, useState } from "react";
import {
  MessageSquare,
  Plus,
  ChevronLeft,
  FolderOpen,
  Trash2,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import { fetchSessions, createSession, deleteSession, fetchSession, fetchSkills } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function Sidebar() {
  const {
    sessions,
    currentSessionId,
    skills,
    sidebarOpen,
    setSessions,
    setCurrentSession,
    setMessages,
    createLocalSession,
    toggleSidebar,
    setSkills,
    setActivePanel,
  } = useAppStore();

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchSessions()
      .then(setSessions)
      .catch(() => {});
    fetchSkills()
      .then(setSkills)
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNewSession = async () => {
    setLoading(true);
    try {
      const session = await createSession("新对话");
      setSessions([session, ...sessions]);
      setCurrentSession(session.id);
      setMessages([]);
    } catch {
      createLocalSession();
    }
    setLoading(false);
  };

  const handleSelectSession = async (sessionId: string) => {
    setCurrentSession(sessionId);
    try {
      const data = await fetchSession(sessionId);
      setMessages(data.messages || []);
    } catch {
      setMessages([]);
    }
  };

  const handleDeleteSession = async (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    try {
      await deleteSession(sessionId);
    } catch {}
    setSessions(sessions.filter((s) => s.id !== sessionId));
    if (currentSessionId === sessionId) {
      setCurrentSession("");
      setMessages([]);
    }
  };

  /* ── Collapsed state ── */
  if (!sidebarOpen) {
    return (
      <div className="w-12 bg-sidebar flex flex-col items-center py-3 gap-2 shrink-0 border-r border-sidebar-border">
        <button
          onClick={toggleSidebar}
          className="text-sidebar-muted hover:text-sidebar-fg p-1.5 rounded-md hover:bg-sidebar-hover transition-all duration-200"
          title="展开侧栏"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
        <button
          onClick={handleNewSession}
          className="text-sidebar-muted hover:text-sidebar-fg p-1.5 rounded-md hover:bg-sidebar-hover transition-all duration-200"
          title="新对话"
        >
          <Plus className="w-4 h-4" />
        </button>
        <div className="flex-1" />
        <button
          onClick={() => setActivePanel("files")}
          className="text-sidebar-muted hover:text-sidebar-fg p-1.5 rounded-md hover:bg-sidebar-hover transition-all duration-200"
          title="文件管理"
        >
          <FolderOpen className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  /* ── Expanded state ── */
  return (
    <div className="w-[260px] bg-sidebar text-sidebar-fg flex flex-col h-full shrink-0 border-r border-sidebar-border">
      {/* Branding */}
      <div className="px-4 py-3.5 flex items-center justify-between border-b border-sidebar-border">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-md bg-accent/20 flex items-center justify-center ring-1 ring-accent/30">
            <span className="text-accent text-[10px] font-bold tracking-tight">AI</span>
          </div>
          <span className="text-sm font-semibold tracking-tight text-sidebar-fg">
            PM Workbench
          </span>
        </div>
        <button
          onClick={toggleSidebar}
          className="text-sidebar-muted hover:text-sidebar-fg p-1 rounded-md hover:bg-sidebar-hover transition-all duration-200"
          title="折叠侧栏"
        >
          <PanelRightClose className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* New Session */}
      <div className="px-3 py-3">
        <button
          onClick={handleNewSession}
          disabled={loading}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg
                     bg-sidebar-surface hover:bg-sidebar-hover
                     text-sidebar-fg text-sm font-medium
                     border border-sidebar-border
                     transition-all duration-200
                     hover:border-accent/30 hover:shadow-sm"
        >
          <Plus className="w-4 h-4 text-accent" />
          <span>新对话</span>
          <span className="ml-auto text-[10px] text-sidebar-muted tracking-wider">⌘N</span>
        </button>
      </div>

      {/* Session List */}
      <div className="flex-1 overflow-y-auto sidebar-scroll px-2">
        <p className="px-2.5 py-2 text-[10px] text-sidebar-muted uppercase tracking-[0.08em] font-semibold">
          会话历史
        </p>
        {sessions.length === 0 ? (
          <p className="px-2.5 py-6 text-xs text-sidebar-muted text-center leading-relaxed">
            暂无会话
            <br />
            <span className="text-[10px] opacity-60">点击上方按钮开始</span>
          </p>
        ) : (
          <div className="space-y-0.5">
            {sessions.map((session) => (
              <button
                key={session.id}
                onClick={() => handleSelectSession(session.id)}
                className={cn(
                  "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-sm text-left transition-all duration-200 group",
                  currentSessionId === session.id
                    ? "bg-sidebar-surface text-sidebar-fg ring-1 ring-accent/20"
                    : "text-sidebar-muted hover:bg-sidebar-surface/60 hover:text-sidebar-fg"
                )}
              >
                <MessageSquare className="w-3 h-3 shrink-0 opacity-60" />
                <span className="truncate flex-1 text-[12.5px]">{session.title}</span>
                <Trash2
                  className="w-3 h-3 opacity-0 group-hover:opacity-100 hover:text-danger transition-all shrink-0"
                  onClick={(e) => handleDeleteSession(e, session.id)}
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Skills */}
      <div className="px-3 py-2.5 border-t border-sidebar-border">
        <p className="px-1 py-1.5 text-[10px] text-sidebar-muted uppercase tracking-[0.08em] font-semibold">
          可用技能
        </p>
        <div className="space-y-0.5">
          {(skills.length > 0 ? skills : [
            { name: "insight-miner", display_name: "洞察矿工", icon: "pickaxe", description: "挖掘用户痛点" },
            { name: "prd-writer", display_name: "PRD写作者", icon: "file-text", description: "撰写正式PRD" },
          ]).map((skill: any) => (
            <div
              key={skill.name}
              className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs
                         text-sidebar-muted hover:text-sidebar-fg hover:bg-sidebar-surface/60
                         cursor-pointer transition-all duration-200"
              title={skill.description}
            >
              <span className="text-sm shrink-0">
                {skill.icon === "pickaxe" ? "⛏️" : "📄"}
              </span>
              <span className="text-[12px]">{skill.display_name}</span>
            </div>
          ))}
        </div>
      </div>

      {/* File Management */}
      <div className="px-3 py-2.5 border-t border-sidebar-border">
        <button
          onClick={() => setActivePanel("files")}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs
                     text-sidebar-muted hover:text-sidebar-fg hover:bg-sidebar-surface/60
                     cursor-pointer transition-all duration-200"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span className="text-[12px]">浏览文档</span>
        </button>
      </div>
    </div>
  );
}
