"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetApiChatSessionsQueryKey,
  useDeleteApiChatSessionsId,
  useGetApiAuthGetSession,
  useGetApiChatSessions,
  useGetApiDocuments,
  usePostApiAuthSignOut,
  usePostApiChatSessions,
} from "@repo/ui-clients";
import {
  FileTextIcon,
  LogOutIcon,
  MessageSquareIcon,
  PlusIcon,
  SettingsIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Orb } from "@/components/ui/thinking-orbs";
import { toast } from "@/components/ui/toast";
import { StatusBadge, VersionBadge } from "@/components/documents/document-badges";
import { AccountDialog } from "@/components/workspace/account-dialog";
import { ThemeToggle } from "@/components/workspace/theme-toggle";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/use-auth-store";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

export function WorkspaceSidebar() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const storeUser = useAuthStore((state) => state.user);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const activeSessionId = useWorkspaceStore((state) => state.activeSessionId);
  const setActiveSessionId = useWorkspaceStore((state) => state.setActiveSessionId);
  const selectedDocumentIds = useWorkspaceStore((state) => state.selectedDocumentIds);
  const toggleDocumentId = useWorkspaceStore((state) => state.toggleDocumentId);
  const setSelectedDocumentIds = useWorkspaceStore((state) => state.setSelectedDocumentIds);
  const clearScope = useWorkspaceStore((state) => state.clearScope);
  const setActiveView = useWorkspaceStore((state) => state.setActiveView);
  const resetWorkspace = useWorkspaceStore((state) => state.resetWorkspace);

  const [accountOpen, setAccountOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);

  const sessionQuery = useGetApiAuthGetSession();
  const sessionsQuery = useGetApiChatSessions();
  const documentsQuery = useGetApiDocuments({
    query: {
      refetchInterval: (query) =>
        query.state.data?.some(
          (doc) => doc.latestVersion?.status === "processing" || doc.activeVersion?.status === "processing",
        )
          ? 3000
          : false,
    },
  });
  const createSession = usePostApiChatSessions();
  const deleteSession = useDeleteApiChatSessionsId();
  const signOut = usePostApiAuthSignOut();

  const documents = documentsQuery.data ?? [];
  const readyDocuments = documents.filter((doc) => doc.activeVersion?.status === "ready");

  async function handleNewChat() {
    try {
      const session = await createSession.mutateAsync({ data: {} });
      setActiveSessionId(session.id);
      setActiveView("chat");
      await queryClient.invalidateQueries({ queryKey: getGetApiChatSessionsQueryKey() });
    } catch (cause) {
      toast.add({ title: "Could not start a chat", description: apiErrorMessage(cause, "Try again."), type: "error" });
    }
  }

  function handleDeleteSession(id: string) {
    deleteSession.mutate(
      { id },
      {
        onSuccess: async () => {
          if (activeSessionId === id) setActiveSessionId(null);
          await queryClient.invalidateQueries({ queryKey: getGetApiChatSessionsQueryKey() });
        },
        onError: (cause) => {
          toast.add({ title: "Could not delete chat", description: apiErrorMessage(cause, "Try again."), type: "error" });
        },
      },
    );
  }

  async function handleSignOut() {
    try {
      await signOut.mutateAsync();
    } catch {
      // Fall through to local cleanup: the session may already be expired.
    }
    setLogoutOpen(false);
    clearAuth();
    resetWorkspace();
    queryClient.clear();
    router.replace("/login");
  }

  const user = sessionQuery.data?.user ?? storeUser;
  const initials = (user?.name ?? user?.email ?? "?").slice(0, 1).toUpperCase();

  return (
    <>
      <Sidebar>
        <SidebarHeader className="gap-3 p-3">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" render={<Link href="/" />}>
                <BrandLogo size="md" subtitle="Document intelligence" />
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <Button onClick={handleNewChat} disabled={createSession.isPending} className="w-full justify-start">
            <PlusIcon data-icon="inline-start" />
            New chat
          </Button>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Conversations</SidebarGroupLabel>
            <SidebarGroupContent>
              {sessionsQuery.isLoading ? (
                <div className="flex flex-col gap-2 p-2">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : (
                <SidebarMenu>
                  {(sessionsQuery.data ?? []).map((session) => (
                    <SidebarMenuItem key={session.id}>
                      <SidebarMenuButton
                        isActive={session.id === activeSessionId}
                        onClick={() => {
                          setActiveSessionId(session.id);
                          setActiveView("chat");
                        }}
                      >
                        <MessageSquareIcon />
                        <span className="truncate">{session.title}</span>
                      </SidebarMenuButton>
                      <SidebarMenuAction
                        aria-label={`Delete ${session.title}`}
                        onClick={() => handleDeleteSession(session.id)}
                        showOnHover
                      >
                        <Trash2Icon />
                      </SidebarMenuAction>
                    </SidebarMenuItem>
                  ))}
                  {(sessionsQuery.data ?? []).length === 0 ? (
                    <p className="px-2 py-1 text-xs text-muted-foreground">
                      No chats yet. Start one above.
                    </p>
                  ) : null}
                </SidebarMenu>
              )}
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarSeparator />

          <SidebarGroup>
            <SidebarGroupLabel>Document scope</SidebarGroupLabel>
            {selectedDocumentIds.length > 0 ? (
              <SidebarGroupAction title="Reset scope to all documents" onClick={clearScope}>
                <XIcon />
                <span className="sr-only">Reset document scope</span>
              </SidebarGroupAction>
            ) : null}
            <SidebarGroupContent>
              {documentsQuery.isLoading ? (
                <div className="flex flex-col gap-2 p-2">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : documents.length === 0 ? (
                <p className="px-2 py-1 text-xs text-muted-foreground">
                  Upload documents to scope your chats.
                </p>
              ) : (
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      isActive={selectedDocumentIds.length === 0}
                      onClick={() => {
                        if (selectedDocumentIds.length === 0) {
                          setSelectedDocumentIds(readyDocuments.map((doc) => doc.id));
                        } else {
                          setSelectedDocumentIds([]);
                        }
                      }}
                    >
                      <Checkbox
                        checked={selectedDocumentIds.length === 0}
                        tabIndex={-1}
                        aria-hidden
                        className="pointer-events-none"
                      />
                      <span>All active documents</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  {documents.map((doc) => {
                    const latestOrActive = doc.latestVersion ?? doc.activeVersion;
                    const processing = latestOrActive?.status === "processing";
                    return (
                      <SidebarMenuItem key={doc.id}>
                        <SidebarMenuButton
                          isActive={selectedDocumentIds.includes(doc.id)}
                          onClick={() => toggleDocumentId(doc.id)}
                          className="pr-24"
                        >
                          <Checkbox
                            checked={selectedDocumentIds.includes(doc.id)}
                            tabIndex={-1}
                            aria-hidden
                            className="pointer-events-none"
                          />
                          {processing ? (
                            <Orb state="compacting" size={14} className="shrink-0 text-primary" />
                          ) : (
                            <FileTextIcon />
                          )}
                          <span className="truncate">{doc.title}</span>
                        </SidebarMenuButton>
                        <span className="pointer-events-none absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
                          <VersionBadge version={latestOrActive?.versionNumber} />
                          {latestOrActive ? <StatusBadge status={latestOrActive.status} /> : null}
                        </span>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              )}
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="gap-2 border-t border-sidebar-border/80 p-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              aria-label="Open account settings"
              className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
            >
              <Avatar className="size-8 shrink-0">
                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-sm font-medium">{user?.name ?? "Signed in"}</span>
                <span className="truncate text-xs text-muted-foreground">{user?.email}</span>
              </div>
              <SettingsIcon className="size-3.5 shrink-0 text-muted-foreground" />
            </button>
            <ThemeToggle />
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setLogoutOpen(true)}
            className="w-full justify-start text-muted-foreground hover:text-foreground"
          >
            <LogOutIcon data-icon="inline-start" />
            Sign out
          </Button>
        </SidebarFooter>
      </Sidebar>

      <AccountDialog open={accountOpen} onOpenChange={setAccountOpen} />

      <AlertDialog open={logoutOpen} onOpenChange={setLogoutOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out of DocLens?</AlertDialogTitle>
            <AlertDialogDescription>
              You&apos;ll need to sign back in to access your uploaded documents and chat sessions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleSignOut}
              disabled={signOut.isPending}
            >
              {signOut.isPending ? <Spinner data-icon="inline-start" /> : null}
              Sign out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
