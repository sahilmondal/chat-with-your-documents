"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetApiChatSessionsIdQueryKey,
  getGetApiChatSessionsQueryKey,
  streamChatMessage,
  useGetApiChatSessionsId,
  useGetApiDocuments,
  usePostApiChatSessions,
  type ChatMessage,
  type Citation,
  type ConfidenceLevel,
  type DocumentListItem,
  type SessionDetail,
} from "@repo/ui-clients";
import { ArrowUpRightIcon, FileTextIcon, SparklesIcon, UploadIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Marker, MarkerContent } from "@/components/ui/marker";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Skeleton } from "@/components/ui/skeleton";
import { Orb } from "@/components/ui/thinking-orbs";
import { toast } from "@/components/ui/toast";
import { ChatComposer } from "@/components/chat/chat-composer";
import { ChatMessageItem, type StreamPhase } from "@/components/chat/chat-message-item";
import { apiErrorMessage } from "@/lib/api-error";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

interface StreamingState {
  userText: string;
  userCreatedAt: string;
  text: string;
  citations: Citation[];
  confidence: ConfidenceLevel;
  status: StreamPhase;
}

function suggestedQuestionsFrom(documents: DocumentListItem[]): string[] {
  const questions: string[] = [];
  for (const doc of documents) {
    if (doc.activeVersion?.status !== "ready") continue;
    for (const question of doc.activeVersion.suggestedQuestions ?? []) {
      if (!questions.includes(question)) questions.push(question);
      if (questions.length >= 4) return questions;
    }
  }
  return questions;
}

export function ChatView() {
  const queryClient = useQueryClient();
  const activeSessionId = useWorkspaceStore((state) => state.activeSessionId);
  const setActiveSessionId = useWorkspaceStore((state) => state.setActiveSessionId);
  const selectedDocumentIds = useWorkspaceStore((state) => state.selectedDocumentIds);
  const openInspector = useWorkspaceStore((state) => state.openInspector);
  const pendingPrompt = useWorkspaceStore((state) => state.pendingPrompt);
  const setPendingPrompt = useWorkspaceStore((state) => state.setPendingPrompt);
  const setActiveView = useWorkspaceStore((state) => state.setActiveView);
  const chatLayout = useWorkspaceStore((state) => state.chatLayout);
  const setAgentActivity = useWorkspaceStore((state) => state.setAgentActivity);

  const [streaming, setStreaming] = useState<StreamingState | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sendRef = useRef<(text: string) => void>(() => {});
  const createSession = usePostApiChatSessions();

  const detailQuery = useGetApiChatSessionsId(activeSessionId ?? "", {
    query: { enabled: activeSessionId != null },
  });
  const documentsQuery = useGetApiDocuments();

  const messages: ChatMessage[] = detailQuery.data?.messages ?? [];
  const documents = documentsQuery.data ?? [];
  const readyDocuments = documents.filter((doc) => doc.activeVersion?.status === "ready");
  const suggestions = suggestedQuestionsFrom(documents);

  async function send(text: string) {
    const content = text.trim();
    if (!content || streaming) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const userCreatedAt = new Date().toISOString();
    setAgentActivity("searching");
    setStreaming({
      userText: content,
      userCreatedAt,
      text: "",
      citations: [],
      confidence: null,
      status: "retrieving",
    });

    try {
      let sessionId = activeSessionId;
      if (!sessionId) {
        const session = await createSession.mutateAsync({ data: { title: content.slice(0, 60) } });
        sessionId = session.id;
        setActiveSessionId(sessionId);
        await queryClient.invalidateQueries({ queryKey: getGetApiChatSessionsQueryKey() });
      }

      const finalMessage = await streamChatMessage(
        sessionId,
        { content, documentIds: selectedDocumentIds.length > 0 ? selectedDocumentIds : undefined },
        {
          onCitations: (event) => {
            setStreaming((state) =>
              state ? { ...state, citations: event.citations, confidence: event.confidence } : state,
            );
          },
          onDelta: (delta) => {
            setAgentActivity("streaming");
            setStreaming((state) =>
              state ? { ...state, status: "streaming", text: state.text + delta } : state,
            );
          },
        },
        { signal: controller.signal },
      );

      // Optimistically commit the turn into cache before clearing `streaming` so there is zero flash.
      const detailKey = getGetApiChatSessionsIdQueryKey(sessionId);
      queryClient.setQueryData<SessionDetail>(detailKey, (existing) => {
        const prevMessages = existing?.messages ?? [];
        const userMsg: ChatMessage = {
          id: `optimistic-user-${Date.now()}`,
          sessionId,
          role: "user",
          content,
          citations: null,
          confidence: null,
          createdAt: userCreatedAt,
        };
        if (!existing) return existing;
        return {
          ...existing,
          messages: [...prevMessages, userMsg, finalMessage],
        };
      });

      setStreaming(null);
      setAgentActivity("idle");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: detailKey }),
        queryClient.invalidateQueries({ queryKey: getGetApiChatSessionsQueryKey() }),
      ]);
    } catch (cause) {
      if (controller.signal.aborted) {
        setAgentActivity("idle");
        return;
      }
      setAgentActivity("error");
      toast.add({
        title: "Message failed",
        description: apiErrorMessage(cause, "Try again."),
        type: "error",
      });
      setTimeout(() => {
        if (useWorkspaceStore.getState().agentActivity === "error") {
          setAgentActivity("idle");
        }
      }, 3000);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setStreaming(null);
    }
  }

  useEffect(() => {
    sendRef.current = send;
  });

  useEffect(() => {
    if (pendingPrompt) {
      setPendingPrompt(null);
      sendRef.current(pendingPrompt);
    }
  }, [pendingPrompt, setPendingPrompt]);

  useEffect(() => () => abortRef.current?.abort(), []);

  function handleStop() {
    abortRef.current?.abort();
    setStreaming(null);
    setAgentActivity("idle");
  }

  const showEmpty = messages.length === 0 && !streaming && !detailQuery.isLoading;
  const containerWidth = chatLayout === "wide" ? "max-w-5xl" : "max-w-3xl";

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {detailQuery.isLoading && activeSessionId ? (
        <div className={cn("mx-auto flex w-full flex-1 flex-col gap-5 overflow-hidden p-6", containerWidth)}>
          <Skeleton className="h-14 w-2/3 self-end rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-20 w-4/5 rounded-2xl" />
        </div>
      ) : showEmpty ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-8 sm:px-6">
          <div className={cn("mx-auto flex w-full flex-1 flex-col justify-center gap-8", containerWidth)}>
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="flex size-16 items-center justify-center rounded-2xl border bg-card text-primary shadow-sm">
                <Orb state="base" size={40} label="DocLens AI" />
              </div>
              <div className="flex max-w-md flex-col gap-1.5">
                <h1 className="text-xl font-semibold tracking-tight">
                  Ask your documents anything
                </h1>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Answers stream with verified citations so you can inspect every claim against the
                  exact source page or table.
                </p>
              </div>
            </div>

            {readyDocuments.length === 0 ? (
              <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 rounded-2xl border border-dashed bg-muted/30 p-6 text-center">
                <FileTextIcon className="size-5 text-muted-foreground" />
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium">No indexed documents yet</p>
                  <p className="text-xs text-muted-foreground">
                    Upload a PDF, DOCX, CSV, or Markdown file to unlock grounded Q&amp;A.
                  </p>
                </div>
                <Button size="sm" onClick={() => setActiveView("documents")}>
                  <UploadIcon data-icon="inline-start" />
                  Upload documents
                </Button>
              </div>
            ) : suggestions.length > 0 ? (
              <div className="mx-auto flex w-full max-w-2xl flex-col gap-2.5">
                <p className="flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <SparklesIcon className="size-3.5 text-primary" />
                  Suggested from your active library
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {suggestions.map((question) => (
                    <button
                      key={question}
                      type="button"
                      onClick={() => send(question)}
                      className="group flex items-start justify-between gap-2 rounded-xl border bg-card p-3.5 text-left text-sm leading-snug transition-colors hover:border-primary/40 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="line-clamp-2 text-foreground/90">{question}</span>
                      <ArrowUpRightIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <MessageScrollerProvider autoScroll>
          <MessageScroller className="min-h-0 flex-1">
            <MessageScrollerViewport className="px-4 py-6 sm:px-6">
              <MessageScrollerContent className={cn("mx-auto w-full", containerWidth)}>
                <MessageScrollerItem messageId="scope-marker">
                  <Marker variant="separator">
                    <MarkerContent>
                      {selectedDocumentIds.length === 0
                        ? "Chatting across all active documents"
                        : `Scoped to ${selectedDocumentIds.length} ${selectedDocumentIds.length === 1 ? "document" : "documents"}`}
                    </MarkerContent>
                  </Marker>
                </MessageScrollerItem>

                {messages.map((message) => (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={message.role === "user"}
                  >
                    <ChatMessageItem message={message} onCite={openInspector} />
                  </MessageScrollerItem>
                ))}

                {streaming ? (
                  <>
                    <MessageScrollerItem messageId="streaming-user" scrollAnchor>
                      <ChatMessageItem
                        onCite={openInspector}
                        message={{
                          id: "streaming-user",
                          sessionId: activeSessionId ?? "",
                          role: "user",
                          content: streaming.userText,
                          citations: null,
                          confidence: null,
                          createdAt: streaming.userCreatedAt,
                        }}
                      />
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="streaming">
                      <ChatMessageItem
                        streaming
                        streamPhase={streaming.status}
                        onCite={openInspector}
                        message={{
                          id: "streaming",
                          sessionId: activeSessionId ?? "",
                          role: "assistant",
                          content: streaming.text,
                          citations: streaming.citations,
                          confidence: streaming.confidence,
                          createdAt: new Date().toISOString(),
                        }}
                      />
                    </MessageScrollerItem>
                  </>
                ) : null}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      )}

      <ChatComposer streaming={streaming != null} onSend={send} onStop={handleStop} />
    </div>
  );
}
