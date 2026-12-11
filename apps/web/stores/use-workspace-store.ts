import { create } from "zustand";
import type { Citation } from "@repo/ui-clients";
import type { PromptLayout, PromptMode } from "@/components/ui/prompt-bar";

export type WorkspaceView = "chat" | "documents";
export type AgentActivity = "idle" | "searching" | "streaming" | "error";

interface WorkspaceState {
  activeSessionId: string | null;
  /** Scope filter: empty = chat across all active documents. */
  selectedDocumentIds: string[];
  inspectedCitation: Citation | null;
  inspectorOpen: boolean;
  inspectedDocumentId: string | null;
  activeView: WorkspaceView;
  /** A suggested question picked in the Documents view, to send on next render of Chat. */
  pendingPrompt: string | null;
  chatLayout: PromptLayout;
  promptMode: PromptMode;
  agentActivity: AgentActivity;
  setActiveSessionId: (id: string | null) => void;
  toggleDocumentId: (id: string) => void;
  setSelectedDocumentIds: (ids: string[]) => void;
  clearScope: () => void;
  openInspector: (citation: Citation) => void;
  closeInspector: () => void;
  setInspectedDocumentId: (id: string | null) => void;
  setActiveView: (view: WorkspaceView) => void;
  setPendingPrompt: (prompt: string | null) => void;
  setChatLayout: (layout: PromptLayout) => void;
  setPromptMode: (mode: PromptMode) => void;
  setAgentActivity: (activity: AgentActivity) => void;
  resetWorkspace: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>()((set) => ({
  activeSessionId: null,
  selectedDocumentIds: [],
  inspectedCitation: null,
  inspectorOpen: false,
  inspectedDocumentId: null,
  activeView: "chat",
  pendingPrompt: null,
  chatLayout: "compact",
  promptMode: "Balanced",
  agentActivity: "idle",
  setActiveSessionId: (id) => set({ activeSessionId: id }),
  toggleDocumentId: (id) =>
    set((state) => ({
      selectedDocumentIds: state.selectedDocumentIds.includes(id)
        ? state.selectedDocumentIds.filter((item) => item !== id)
        : [...state.selectedDocumentIds, id],
    })),
  setSelectedDocumentIds: (ids) => set({ selectedDocumentIds: ids }),
  clearScope: () => set({ selectedDocumentIds: [] }),
  openInspector: (citation) => set({ inspectedCitation: citation, inspectorOpen: true }),
  closeInspector: () => set({ inspectorOpen: false }),
  setInspectedDocumentId: (id) => set({ inspectedDocumentId: id }),
  setActiveView: (view) => set({ activeView: view }),
  setPendingPrompt: (prompt) => set({ pendingPrompt: prompt }),
  setChatLayout: (layout) => set({ chatLayout: layout }),
  setPromptMode: (mode) => set({ promptMode: mode }),
  setAgentActivity: (activity) => set({ agentActivity: activity }),
  resetWorkspace: () =>
    set({
      activeSessionId: null,
      selectedDocumentIds: [],
      inspectedCitation: null,
      inspectorOpen: false,
      inspectedDocumentId: null,
      activeView: "chat",
      pendingPrompt: null,
      chatLayout: "compact",
      promptMode: "Balanced",
      agentActivity: "idle",
    }),
}));
