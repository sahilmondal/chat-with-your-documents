"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";
import { useGetApiDocuments } from "@repo/ui-clients";
import { BookOpenIcon, SendHorizontalIcon, SquareIcon } from "lucide-react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

export function ChatComposer({
  streaming,
  onSend,
  onStop,
}: {
  streaming: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const [value, setValue] = useState("");
  const selectedDocumentIds = useWorkspaceStore((state) => state.selectedDocumentIds);
  const documentsQuery = useGetApiDocuments();
  const documents = documentsQuery.data ?? [];

  const scopedTitles =
    selectedDocumentIds.length === 0
      ? null
      : selectedDocumentIds
          .map((id) => documents.find((doc) => doc.id === id)?.title ?? "Document")
          .slice(0, 2);
  const scopeSummary =
    selectedDocumentIds.length === 0
      ? "All active documents"
      : selectedDocumentIds.length <= 2
        ? scopedTitles?.join(", ")
        : `${scopedTitles?.join(", ")} +${selectedDocumentIds.length - 2} more`;

  function submit() {
    const text = value.trim();
    if (!text || streaming) return;
    setValue("");
    onSend(text);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl p-4 pt-2">
      <InputGroup>
        <InputGroupAddon align="block-start">
          <InputGroupText>
            <BookOpenIcon />
            {scopeSummary}
          </InputGroupText>
        </InputGroupAddon>
        <InputGroupTextarea
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about your documents… (Enter to send, Shift+Enter for a new line)"
          rows={2}
          aria-label="Chat message"
        />
        <InputGroupAddon align="block-end" className="justify-end">
          {streaming ? (
            <InputGroupButton size="sm" onClick={onStop} aria-label="Stop generating">
              <SquareIcon />
              Stop
            </InputGroupButton>
          ) : (
            <InputGroupButton type="submit" size="icon-sm" disabled={value.trim() === ""} aria-label="Send message">
              <SendHorizontalIcon />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
