"use client";

import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkspaceSidebar } from "@/components/workspace/app-sidebar";
import { ChatView } from "@/components/chat/chat-view";
import { SourceInspector } from "@/components/chat/source-inspector";
import { DocumentDialog } from "@/components/documents/document-dialog";
import { DocumentsView } from "@/components/documents/documents-view";
import { useWorkspaceStore, type WorkspaceView } from "@/stores/use-workspace-store";

export function WorkspaceShell() {
  const activeView = useWorkspaceStore((state) => state.activeView);
  const setActiveView = useWorkspaceStore((state) => state.setActiveView);

  return (
    <SidebarProvider>
      <WorkspaceSidebar />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger />
          <Tabs
            value={activeView}
            onValueChange={(value) => setActiveView(value as WorkspaceView)}
          >
            <TabsList>
              <TabsTrigger value="chat">Chat</TabsTrigger>
              <TabsTrigger value="documents">Documents</TabsTrigger>
            </TabsList>
          </Tabs>
        </header>
        <div className="flex min-h-0 flex-1 flex-col">
          {activeView === "chat" ? <ChatView /> : <DocumentsView />}
        </div>
        <SourceInspector />
        <DocumentDialog />
      </SidebarInset>
    </SidebarProvider>
  );
}
