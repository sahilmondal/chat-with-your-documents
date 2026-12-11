"use client";

import { useState } from "react";
import type { ChatMessage, Citation } from "@repo/ui-clients";
import { BookOpenIcon, CheckIcon, CopyIcon, SearchIcon, SparklesIcon } from "lucide-react";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "@/components/ui/message";
import { Orb, type OrbLook } from "@/components/ui/thinking-orbs";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { Markdown } from "@/components/chat/markdown";
import { ConfidenceBadge } from "@/components/documents/document-badges";
import { useSmoothText } from "@/hooks/use-smooth-text";
import { formatTime } from "@/lib/format";

export type StreamPhase = "retrieving" | "streaming";

export function ChatMessageItem({
  message,
  streaming = false,
  streamPhase,
  onCite,
}: {
  message: ChatMessage;
  streaming?: boolean;
  streamPhase?: StreamPhase;
  onCite: (citation: Citation) => void;
}) {
  const [copied, setCopied] = useState(false);
  const citations = message.citations ?? [];
  const smoothText = useSmoothText(message.content, streaming && message.role === "assistant");

  if (message.role === "user") {
    return (
      <Message align="end">
        <MessageContent>
          <Bubble variant="default" align="end">
            <BubbleContent className="whitespace-pre-wrap">{message.content}</BubbleContent>
          </Bubble>
          <MessageFooter>{formatTime(message.createdAt)}</MessageFooter>
        </MessageContent>
      </Message>
    );
  }

  const orbLook: OrbLook = streaming
    ? streamPhase === "retrieving" && smoothText === ""
      ? { state: "searching", variant: "lighthouse" }
      : { state: "working", variant: "gyro" }
    : message.confidence === "insufficient"
      ? { state: "waiting" }
      : { state: "base" };

  function handleCopy() {
    navigator.clipboard
      .writeText(message.content)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  }

  const isRetrieving = streaming && streamPhase === "retrieving" && smoothText === "";

  return (
    <Message align="start">
      <MessageAvatar className="size-8 border bg-card text-primary shadow-xs">
        <Orb {...orbLook} size={20} label="DocLens AI" />
      </MessageAvatar>
      <MessageContent>
        <MessageHeader>
          <span className="flex items-center gap-2">
            <span className="font-medium text-foreground">DocLens</span>
            <ConfidenceBadge confidence={message.confidence} />
          </span>
        </MessageHeader>

        {streaming ? (
          <Trace>
            <TraceLine status={isRetrieving ? "running" : undefined}>
              <TraceIcon>
                <SearchIcon />
              </TraceIcon>
              <TraceTitle>
                {isRetrieving ? "Searching your documents" : "Retrieved grounded excerpts"}
              </TraceTitle>
              {citations.length > 0 ? (
                <TraceDescription>
                  {citations.length} {citations.length === 1 ? "source" : "sources"}
                </TraceDescription>
              ) : null}
            </TraceLine>
            {!isRetrieving ? (
              <TraceLine status="running">
                <TraceIcon>
                  <SparklesIcon />
                </TraceIcon>
                <TraceTitle>Streaming answer</TraceTitle>
              </TraceLine>
            ) : null}
          </Trace>
        ) : null}

        {smoothText !== "" ? (
          <Bubble variant="ghost">
            <BubbleContent className="w-full">
              <Markdown
                text={smoothText}
                citations={citations}
                onCite={onCite}
                streaming={streaming}
              />
            </BubbleContent>
          </Bubble>
        ) : null}

        {!streaming && citations.length > 0 ? (
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <TraceLine>
                <TraceIcon>
                  <BookOpenIcon />
                </TraceIcon>
                <TraceTitle>
                  Verified against {citations.length} {citations.length === 1 ? "source" : "sources"}
                </TraceTitle>
                <TraceDescription>
                  {citations.filter((citation) => citation.pageNumber != null).length} with pages
                </TraceDescription>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <Trace>
                {citations.map((citation) => (
                  <button key={citation.chunkId} type="button" onClick={() => onCite(citation)}>
                    <TraceLine>
                      <TraceIcon>
                        <BookOpenIcon />
                      </TraceIcon>
                      <TraceTitle>
                        [{citation.index}] {citation.sectionTitle ?? "Excerpt"}
                      </TraceTitle>
                      {citation.pageNumber != null ? (
                        <TraceDescription>Page {citation.pageNumber}</TraceDescription>
                      ) : null}
                    </TraceLine>
                  </button>
                ))}
              </Trace>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        ) : null}

        <MessageFooter className="gap-2">
          <span>{formatTime(message.createdAt)}</span>
          {!streaming && message.content ? (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={handleCopy}
              aria-label={copied ? "Copied answer" : "Copy answer"}
              className="text-muted-foreground hover:text-foreground"
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
            </Button>
          ) : null}
        </MessageFooter>
      </MessageContent>
    </Message>
  );
}
