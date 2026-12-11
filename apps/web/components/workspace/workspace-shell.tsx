"use client";

import { useGetApiChatSessions, useGetApiDocuments } from "@repo/ui-clients";
import { FileTextIcon, MessageSquareIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Orb, type OrbLook } from "@/components/ui/thinking-orbs";
import { WorkspaceSidebar } from "@/components/workspace/app-sidebar";
import { ChatView } from "@/components/chat/chat-view";
import { SourceInspector } from "@/components/chat/source-inspector";
import { DocumentDialog } from "@/components/documents/document-dialog";
import { DocumentsView } from "@/components/documents/documents-view";
import { useWorkspaceStore, type AgentActivity, type WorkspaceView } from "@/stores/use-workspace-store";

const ACTIVITY_ORB: Record<AgentActivity, OrbLook> = {
  idle: { state: "base" },
  searching: { state: "searching", variant: "lighthouse" },
  streaming: { state: "working", variant: "gyro" },
  error: { state: "retrying" },
};

const ACTIVITY_LABEL: Record<AgentActivity, string> = {
  idle: "Ready",
  searching: "Searching sources",
  streaming: "Answering",
  error: "Attention needed",
};

export function WorkspaceShell() {
  const activeView = useWorkspaceStore((state) => state.activeView);
  const setActiveView = useWorkspaceStore((state) => state.setActiveView);
  const activeSessionId = useWorkspaceStore((state) => state.activeSessionId);
  const selectedDocumentIds = useWorkspaceStore((state) => state.selectedDocumentIds);
  const agentActivity = useWorkspaceStore((state) => state.agentActivity);

  const sessionsQuery = useGetApiChatSessions();
  const documentsQuery = useGetApiDocuments();

  const activeSession = sessionsQuery.data?.find((s) => s.id === activeSessionId);
  const readyCount = (documentsQuery.data ?? []).filter((d) => d.activeVersion?.status === "ready").length;
  const orbLook = ACTIVITY_ORB[agentActivity];

  return (
    <SidebarProvider className="h-svh overflow-hidden">
      <WorkspaceSidebar />
      <SidebarInset className="min-h-0 overflow-hidden">
        <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur-sm">
          <div className="flex min-w-0 items-center gap-2.5">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4" />
            <Tabs
              value={activeView}
              onValueChange={(value) => setActiveView(value as WorkspaceView)}
            >
              <TabsList>
                <TabsTrigger value="chat">
                  <MessageSquareIcon />
                  Chat
                </TabsTrigger>
                <TabsTrigger value="documents">
                  <FileTextIcon />
                  Documents
                  {readyCount > 0 ? (
                    <span className="ml-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {readyCount}
                    </span>
                  ) : null}
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {activeView === "chat" && activeSession ? (
              <span className="hidden truncate text-sm font-medium text-muted-foreground md:inline">
                {activeSession.title}
              </span>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {activeView === "chat" ? (
              <Badge variant="outline" className="hidden font-normal sm:inline-flex">
                {selectedDocumentIds.length === 0
                  ? `All active (${readyCount})`
                  : `${selectedDocumentIds.length} scoped`}
              </Badge>
            ) : null}
            <div className="flex items-center gap-2 rounded-full border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground">
              <Orb {...orbLook} size={16} className="text-primary" />
              <span className={agentActivity !== "idle" ? "shimmer font-medium text-foreground" : undefined}>
                {ACTIVITY_LABEL[agentActivity]}
              </span>
            </div>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {activeView === "chat" ? <ChatView /> : <DocumentsView />}
        </div>

        <SourceInspector />
        <DocumentDialog />
      </SidebarInset>
    </SidebarProvider>
  );
}
