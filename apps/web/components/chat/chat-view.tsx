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
} from "@repo/ui-clients";
import { MessageSquareIcon, SparklesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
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
import { toast } from "@/components/ui/toast";
import {
  Trace,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { ChatComposer } from "@/components/chat/chat-composer";
import { ChatMessageItem } from "@/components/chat/chat-message-item";
import { apiErrorMessage } from "@/lib/api-error";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

interface StreamingState {
  userText: string;
  text: string;
  citations: Citation[];
  confidence: ConfidenceLevel;
  status: "retrieving" | "streaming";
}

function suggestedQuestionsFrom(documents: DocumentListItem[]): string[] {
  const questions: string[] = [];
  for (const doc of documents) {
    if (doc.activeVersion?.status !== "ready") continue;
    for (const question of doc.activeVersion.suggestedQuestions ?? []) {
      if (!questions.includes(question)) questions.push(question);
      if (questions.length >= 6) return questions;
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

  const [streaming, setStreaming] = useState<StreamingState | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sendRef = useRef<(text: string) => void>(() => {});
  const createSession = usePostApiChatSessions();

  const detailQuery = useGetApiChatSessionsId(activeSessionId ?? "", {
    query: { enabled: activeSessionId != null },
  });
  const documentsQuery = useGetApiDocuments();

  const messages: ChatMessage[] = detailQuery.data?.messages ?? [];
  const suggestions = suggestedQuestionsFrom(documentsQuery.data ?? []);

  async function send(text: string) {
    const content = text.trim();
    if (!content || streaming) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming({ userText: content, text: "", citations: [], confidence: null, status: "retrieving" });
    try {
      let sessionId = activeSessionId;
      if (!sessionId) {
        const session = await createSession.mutateAsync({ data: { title: content.slice(0, 60) } });
        sessionId = session.id;
        setActiveSessionId(sessionId);
        await queryClient.invalidateQueries({ queryKey: getGetApiChatSessionsQueryKey() });
      }
      await streamChatMessage(
        sessionId,
        { content, documentIds: selectedDocumentIds.length > 0 ? selectedDocumentIds : undefined },
        {
          onCitations: (event) => {
            setStreaming((state) =>
              state ? { ...state, citations: event.citations, confidence: event.confidence } : state,
            );
          },
          onDelta: (delta) => {
            setStreaming((state) => (state ? { ...state, status: "streaming", text: state.text + delta } : state));
          },
        },
        { signal: controller.signal },
      );
      await queryClient.invalidateQueries({ queryKey: getGetApiChatSessionsIdQueryKey(sessionId) });
      await queryClient.invalidateQueries({ queryKey: getGetApiChatSessionsQueryKey() });
    } catch (cause) {
      if (controller.signal.aborted) return;
      toast.add({ title: "Message failed", description: apiErrorMessage(cause, "Try again."), type: "error" });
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
  }

  const showEmpty = messages.length === 0 && !streaming && !detailQuery.isLoading;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {detailQuery.isLoading && activeSessionId ? (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 overflow-hidden p-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-16 w-2/3 self-end" />
        </div>
      ) : showEmpty ? (
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-4">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MessageSquareIcon />
                </EmptyMedia>
                <EmptyTitle>Ask your documents anything</EmptyTitle>
                <EmptyDescription>
                  Answers stream back with clickable citations, so you can verify every line
                  against the source.
                </EmptyDescription>
              </EmptyHeader>
              {suggestions.length > 0 ? (
                <EmptyContent>
                  <p className="text-xs font-medium text-muted-foreground">
                    Suggested from your documents
                  </p>
                  <div className="flex w-full flex-col gap-2">
                    {suggestions.map((question) => (
                      <Button
                        key={question}
                        variant="outline"
                        size="sm"
                        className="h-auto justify-start whitespace-normal"
                        onClick={() => send(question)}
                      >
                        <SparklesIcon data-icon="inline-start" />
                        {question}
                      </Button>
                    ))}
                  </div>
                </EmptyContent>
              ) : null}
            </Empty>
          </div>
        </div>
      ) : (
        <MessageScrollerProvider autoScroll>
          <MessageScroller className="min-h-0 flex-1">
            <MessageScrollerViewport className="p-4">
              <MessageScrollerContent className="mx-auto w-full max-w-3xl">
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
                    <MessageScrollerItem messageId="streaming-user">
                      <ChatMessageItem
                        onCite={openInspector}
                        message={{
                          id: "streaming-user",
                          sessionId: activeSessionId ?? "",
                          role: "user",
                          content: streaming.userText,
                          citations: null,
                          confidence: null,
                          createdAt: new Date().toISOString(),
                        }}
                      />
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="streaming" scrollAnchor>
                      <ChatMessageItem
                        streaming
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
                      {streaming.status === "retrieving" && streaming.text === "" ? null : (
                        <Trace>
                          <TraceLine status="running">
                            <TraceIcon>
                              <SparklesIcon />
                            </TraceIcon>
                            <TraceTitle>Streaming answer</TraceTitle>
                            <TraceDescription>
                              {streaming.citations.length} {streaming.citations.length === 1 ? "source" : "sources"}
                            </TraceDescription>
                          </TraceLine>
                        </Trace>
                      )}
                    </MessageScrollerItem>
                  </>
                ) : null}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      )}
      <div className="shrink-0 border-t">
        <ChatComposer streaming={streaming != null} onSend={send} onStop={handleStop} />
      </div>
    </div>
  );
}
