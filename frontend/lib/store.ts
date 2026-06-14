"use client";

import { create } from "zustand";

// ── Types ────────────────────────────────────────────────
export interface Source {
  id: string;
  platform: string;
  url: string;
  title: string;
  snippet: string;
  collected_at?: string;
}

export interface Message {
  id: string;
  session_id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  sources: Source[];
  created_at: string;
}

export interface Session {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  active_skill: string | null;
}

export interface SkillInfo {
  name: string;
  display_name: string;
  description: string;
  triggers: string[];
  icon: string;
}

// ── Store ────────────────────────────────────────────────
interface AppState {
  // Sessions
  sessions: Session[];
  currentSessionId: string | null;
  messages: Message[];

  // Streaming
  isStreaming: boolean;
  streamingContent: string;
  streamingSkill: string | null;

  // Skills
  skills: SkillInfo[];

  // Work Panel
  activePanelView: "source" | "prd-tree" | "insight" | "teardown" | "prototype" | "files" | null;
  panelData: any;

  // Documents
  documents: any[];
  documentCategories: Record<string, any>;
  selectedDocContent: string | null;
  setDocuments: (docs: any[]) => void;
  setDocumentCategories: (cats: Record<string, any>) => void;
  setSelectedDocContent: (content: string | null) => void;

  // Skill hint (shown in chat input after clicking a skill)
  lastClickedSkill: string | null;
  lastClickedSkillTrigger: string;
  setLastClickedSkill: (skill: string | null, trigger?: string) => void;

  // UI
  sidebarOpen: boolean;

  // Actions
  setSessions: (sessions: Session[]) => void;
  setCurrentSession: (sessionId: string) => void;
  addMessage: (msg: Message) => void;
  setMessages: (msgs: Message[]) => void;
  setStreaming: (val: boolean) => void;
  appendStreamContent: (text: string) => void;
  setStreamingSkill: (skill: string | null) => void;
  stopStreaming: () => void;
  setSkills: (skills: SkillInfo[]) => void;
  setActivePanel: (view: "source" | "prd-tree" | "insight" | "teardown" | "prototype" | "files" | null, data?: any) => void;
  toggleSidebar: () => void;
  createLocalSession: () => string;
}

export const useAppStore = create<AppState>((set) => ({
  sessions: [],
  currentSessionId: null,
  messages: [],
  isStreaming: false,
  streamingContent: "",
  streamingSkill: null,
  skills: [],
  activePanelView: null,
  panelData: null,
  documents: [],
  documentCategories: {},
  selectedDocContent: null,
  lastClickedSkill: null,
  lastClickedSkillTrigger: "",
  setLastClickedSkill: (skill, trigger) => set({ lastClickedSkill: skill, lastClickedSkillTrigger: trigger || "" }),
  sidebarOpen: true,

  setSessions: (sessions) => set({ sessions }),
  setCurrentSession: (sessionId) => set({ currentSessionId: sessionId }),
  addMessage: (msg) =>
    set((state) => ({ messages: [...state.messages, msg] })),
  setMessages: (msgs) => set({ messages: msgs }),
  setStreaming: (val) =>
    set((state) => ({
      isStreaming: val,
      // When streaming ends normally, flush the streaming content as a message
      ...(val === false && state.streamingContent
        ? {
            messages: [
              ...state.messages,
              {
                id: `msg_${Date.now()}`,
                session_id: state.currentSessionId || "",
                role: "assistant" as const,
                content: state.streamingContent,
                sources: [],
                created_at: new Date().toISOString(),
              },
            ],
            streamingContent: "",
            streamingSkill: null,
          }
        : {}),
    })),
  stopStreaming: () =>
    set((state) => {
      if (!state.isStreaming) return state;
      const content = state.streamingContent
        ? state.streamingContent + "\n\n---\n⚠️ 已手动停止生成"
        : "";
      return {
        isStreaming: false,
        streamingContent: "",
        streamingSkill: null,
        messages: content
          ? [
              ...state.messages,
              {
                id: `msg_${Date.now()}`,
                session_id: state.currentSessionId || "",
                role: "assistant" as const,
                content,
                sources: [],
                created_at: new Date().toISOString(),
              },
            ]
          : state.messages,
      };
    }),
  appendStreamContent: (text) =>
    set((state) => ({ streamingContent: state.streamingContent + text })),
  setStreamingSkill: (skill) => set({ streamingSkill: skill }),
  setSkills: (skills) => set({ skills }),
  setActivePanel: (view, data) =>
    set({ activePanelView: view, panelData: data || null }),
  setDocuments: (docs) => set({ documents: docs }),
  setDocumentCategories: (cats) => set({ documentCategories: cats }),
  setSelectedDocContent: (content) => set({ selectedDocContent: content }),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),

  createLocalSession: () => {
    const id = Math.random().toString(36).substring(2, 15);
    const session: Session = {
      id,
      title: "新对话",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      active_skill: null,
    };
    set((state) => ({
      sessions: [session, ...state.sessions],
      currentSessionId: id,
      messages: [],
    }));
    return id;
  },
}));
