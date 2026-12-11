"use client";

import { useState } from "react";
import { useGetApiDocuments } from "@repo/ui-clients";
import {
  BookOpenIcon,
  FileTextIcon,
  LayersIcon,
  RotateCcwIcon,
  SearchIcon,
  SparklesIcon,
  TableIcon,
  UploadIcon,
} from "lucide-react";
import PromptBar, { type PromptBarMenuItem } from "@/components/ui/prompt-bar";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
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
  const clearScope = useWorkspaceStore((state) => state.clearScope);
  const setActiveView = useWorkspaceStore((state) => state.setActiveView);
  const chatLayout = useWorkspaceStore((state) => state.chatLayout);
  const setChatLayout = useWorkspaceStore((state) => state.setChatLayout);
  const promptMode = useWorkspaceStore((state) => state.promptMode);
  const setPromptMode = useWorkspaceStore((state) => state.setPromptMode);

  const documentsQuery = useGetApiDocuments();
  const documents = documentsQuery.data ?? [];
  const readyDocuments = documents.filter((doc) => doc.activeVersion?.status === "ready");

  const scopedTitles =
    selectedDocumentIds.length === 0
      ? null
      : selectedDocumentIds
          .map((id) => documents.find((doc) => doc.id === id)?.title ?? "Document")
          .slice(0, 2);

  const scopeSummary =
    selectedDocumentIds.length === 0
      ? `All active documents (${readyDocuments.length})`
      : selectedDocumentIds.length <= 2
        ? scopedTitles?.join(", ")
        : `${scopedTitles?.join(", ")} +${selectedDocumentIds.length - 2} more`;

  const addItems: PromptBarMenuItem[] = [
    {
      id: "upload-doc",
      label: "Upload new document",
      icon: UploadIcon,
      onSelect: () => setActiveView("documents"),
    },
    {
      id: "manage-docs",
      label: "Browse document library",
      icon: FileTextIcon,
      onSelect: () => setActiveView("documents"),
    },
    ...(selectedDocumentIds.length > 0
      ? [
          {
            id: "clear-scope",
            label: "Reset to all active docs",
            icon: RotateCcwIcon,
            onSelect: () => clearScope(),
          },
        ]
      : []),
  ];

  const toolItems: PromptBarMenuItem[] = [
    {
      id: "summarize",
      label: "Summarize scoped documents",
      icon: SparklesIcon,
      onSelect: () =>
        setValue("Summarize the key takeaways and conclusions across the active documents."),
    },
    {
      id: "tables",
      label: "Extract tables & metrics",
      icon: TableIcon,
      onSelect: () =>
        setValue("Extract the key tables, figures, and financial or operational metrics with citations."),
    },
    {
      id: "obligations",
      label: "Compare clauses & terms",
      icon: LayersIcon,
      onSelect: () =>
        setValue("Identify key obligations, thresholds, and exceptions mentioned in these documents."),
    },
    {
      id: "find-evidence",
      label: "Find specific evidence",
      icon: SearchIcon,
      onSelect: () => setValue("What evidence in the documents covers "),
    },
  ];

  function handleSubmit(text: string) {
    if (streaming) return;
    setValue("");
    onSend(text);
  }

  return (
    <div className="shrink-0 bg-gradient-to-t from-background via-background/95 to-background/60 px-4 pt-2 pb-4 sm:px-6">
      <div
        className={
          chatLayout === "wide"
            ? "mx-auto flex w-full max-w-5xl flex-col items-center gap-1.5"
            : "mx-auto flex w-full max-w-3xl flex-col items-center gap-1.5"
        }
      >
        <PromptBar
          className="max-w-none"
          value={value}
          onValueChange={setValue}
          onSubmit={handleSubmit}
          onStop={onStop}
          streaming={streaming}
          mode={promptMode}
          onModeChange={setPromptMode}
          layout={chatLayout}
          onLayoutChange={setChatLayout}
          menuSide="top"
          addItems={addItems}
          toolItems={toolItems}
          placeholder="Ask anything about your documents… (Enter to send, Shift+Enter for new line)"
          onVoiceError={(message) =>
            toast.add({ title: "Voice input", description: message, type: "info" })
          }
          headerSlot={
            <div className="flex w-full items-center justify-between gap-2 border-b border-border/60 pb-2">
              <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                <BookOpenIcon className="size-3.5 shrink-0 text-primary" />
                <span className="truncate font-medium text-foreground/85">{scopeSummary}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {selectedDocumentIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={clearScope}
                    className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    Clear filter
                  </button>
                ) : null}
                <Badge
                  variant="secondary"
                  render={
                    <button
                      type="button"
                      onClick={() => setActiveView("documents")}
                      className="cursor-pointer"
                    />
                  }
                  className="text-[11px] font-normal"
                >
                  Library
                </Badge>
              </div>
            </div>
          }
        />
        <p className="text-center text-[11px] text-muted-foreground">
          Every answer is grounded in your indexed documents with clickable source verification.
        </p>
      </div>
    </div>
  );
}
