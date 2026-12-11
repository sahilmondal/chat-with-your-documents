import { ApiError, buildHeaders, captureAuthTokenFrom, getApiBaseUrl } from "./mutator.js";
import type {
  ChatMessage,
  Citation,
  ConfidenceLevel,
  DocumentChunkPreview,
  SendMessageInput,
} from "./generated/models/index.js";

export interface ChatStreamCitations {
  citations: Citation[];
  confidence: ConfidenceLevel;
  chunks?: DocumentChunkPreview[];
}

export interface ChatStreamEvents {
  onCitations?: (event: ChatStreamCitations) => void;
  onDelta?: (text: string) => void;
  onDone?: (message: ChatMessage) => void;
}

/**
 * Typed SSE client for `POST /api/chat/sessions/:id/messages`.
 * Resolves with the final persisted message once the `done` event arrives.
 */
export async function streamChatMessage(
  sessionId: string,
  body: SendMessageInput,
  events: ChatStreamEvents = {},
  opts: { signal?: AbortSignal } = {},
): Promise<ChatMessage> {
  const res = await fetch(`${getApiBaseUrl()}/api/chat/sessions/${sessionId}/messages`, {
    method: "POST",
    headers: { ...buildHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
    credentials: "include",
    signal: opts.signal,
  });
  captureAuthTokenFrom(res);
  if (!res.ok || !res.body) {
    const payload = await res.json().catch(() => null);
    const obj = payload as { error?: { code?: string; message?: string }; code?: string; message?: string } | null;
    const err = obj?.error ?? obj;
    throw new ApiError(res.status, err?.code ?? "REQUEST_FAILED", err?.message ?? `Request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let done: ChatMessage | null = null;

  const handleEvent = (raw: string): void => {
    for (const line of raw.split("\n")) {
      const text = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (!text) continue;
      const event = JSON.parse(text) as
        | { type: "citations"; citations: Citation[]; confidence: ConfidenceLevel; chunks?: DocumentChunkPreview[] }
        | { type: "delta"; text: string }
        | { type: "done"; message: ChatMessage }
        | { type: "error"; code: string; message: string };
      if (event.type === "citations") {
        events.onCitations?.({ citations: event.citations, confidence: event.confidence, chunks: event.chunks });
      } else if (event.type === "delta") {
        events.onDelta?.(event.text);
      } else if (event.type === "done") {
        done = event.message;
        events.onDone?.(event.message);
      } else {
        throw new ApiError(500, event.code, event.message);
      }
    }
  };

  for (;;) {
    const { value, done: finished } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() ?? "";
      for (const part of parts) handleEvent(part);
    }
    if (finished) break;
  }
  if (buffer.trim()) handleEvent(buffer);
  if (!done) throw new ApiError(500, "STREAM_INCOMPLETE", "Stream ended without a final message");
  return done;
}
