"use client";

import type { ChatMessage, Citation } from "@repo/ui-clients";
import { BookOpenIcon, SparklesIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "@/components/ui/message";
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
import { formatTime } from "@/lib/format";

function CitationChip({ citation, onCite }: { citation: Citation; onCite: (citation: Citation) => void }) {
  return (
    <Badge
      variant="secondary"
      render={
        <button
          type="button"
          onClick={() => onCite(citation)}
          aria-label={`Open source ${citation.index}${citation.pageNumber ? `, page ${citation.pageNumber}` : ""}`}
        />
      }
      className="cursor-pointer align-baseline"
    >
      [{citation.index}]
    </Badge>
  );
}

/** Renders assistant text with clickable inline `[n]` citation badges. */
function CitedAnswer({
  content,
  citations,
  onCite,
}: {
  content: string;
  citations: Citation[];
  onCite: (citation: Citation) => void;
}) {
  if (citations.length === 0) return <Markdown text={content} />;
  const parts = content.split(/(\[\d+\])/g);
  return (
    <div className="min-w-0 text-sm leading-relaxed">
      {parts.map((part, index) => {
        const match = /^\[(\d+)\]$/.exec(part);
        const citation = match ? citations.find((item) => item.index === Number(match[1])) : undefined;
        if (match && citation) {
          return (
            <span key={`${part}-${index}`} className="mx-0.5 inline-flex align-baseline">
              <CitationChip citation={citation} onCite={onCite} />
            </span>
          );
        }
        if (!part) return null;
        return <Markdown key={`text-${index}`} text={part} inline className="inline" />;
      })}
    </div>
  );
}

export function ChatMessageItem({
  message,
  streaming = false,
  onCite,
}: {
  message: ChatMessage;
  streaming?: boolean;
  onCite: (citation: Citation) => void;
}) {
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

  const citations = message.citations ?? [];

  return (
    <Message align="start">
      <MessageAvatar>
        <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <SparklesIcon />
        </span>
      </MessageAvatar>
      <MessageContent>
        <MessageHeader>
          <span className="flex items-center gap-2">
            DocLens
            <ConfidenceBadge confidence={message.confidence} />
          </span>
        </MessageHeader>
        {streaming && message.content === "" ? (
          <Trace>
            <TraceLine status="running">
              <TraceIcon>
                <BookOpenIcon />
              </TraceIcon>
              <TraceTitle>Searching your documents</TraceTitle>
            </TraceLine>
          </Trace>
        ) : (
          <Bubble variant="ghost">
            <BubbleContent className="w-full">
              <CitedAnswer content={message.content} citations={citations} onCite={onCite} />
            </BubbleContent>
          </Bubble>
        )}
        {!streaming && citations.length > 0 ? (
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <TraceLine>
                <TraceIcon>
                  <BookOpenIcon />
                </TraceIcon>
                <TraceTitle>
                  Used {citations.length} {citations.length === 1 ? "source" : "sources"}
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
        <MessageFooter>{formatTime(message.createdAt)}</MessageFooter>
      </MessageContent>
    </Message>
  );
}
