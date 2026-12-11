"use client";

import { useState } from "react";
import { useGetApiDocumentsId, useGetApiDocumentsIdChunks } from "@repo/ui-clients";
import { DownloadIcon, MessageSquareIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { Markdown } from "@/components/chat/markdown";
import { downloadDocumentFile } from "@/components/chat/source-inspector";
import { StatusBadge, VersionBadge } from "@/components/documents/document-badges";
import { apiErrorMessage } from "@/lib/api-error";
import { formatBytes, formatDate } from "@/lib/format";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

export function DocumentDialog() {
  const documentId = useWorkspaceStore((state) => state.inspectedDocumentId);
  const setInspectedDocumentId = useWorkspaceStore((state) => state.setInspectedDocumentId);
  const setSelectedDocumentIds = useWorkspaceStore((state) => state.setSelectedDocumentIds);
  const setPendingPrompt = useWorkspaceStore((state) => state.setPendingPrompt);
  const setActiveView = useWorkspaceStore((state) => state.setActiveView);

  const [chunkPage, setChunkPage] = useState(1);
  const [downloadingVersionId, setDownloadingVersionId] = useState<string | null>(null);

  const detailQuery = useGetApiDocumentsId(documentId ?? "", {
    query: { enabled: documentId != null },
  });
  const chunksQuery = useGetApiDocumentsIdChunks(
    documentId ?? "",
    { page: chunkPage, pageSize: 20 },
    { query: { enabled: documentId != null } },
  );

  const detail = detailQuery.data;
  const active = detail?.activeVersion ?? null;
  const chunksData = chunksQuery.data;
  const totalChunks = chunksData?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalChunks / 20));

  async function handleDownload(versionId: string, fileName: string) {
    if (!documentId) return;
    setDownloadingVersionId(versionId);
    try {
      await downloadDocumentFile(documentId, versionId, fileName);
    } catch (cause) {
      toast.add({ title: "Download failed", description: apiErrorMessage(cause, "Try again."), type: "error" });
    } finally {
      setDownloadingVersionId(null);
    }
  }

  function handleAskQuestion(question: string) {
    if (!documentId) return;
    setSelectedDocumentIds([documentId]);
    setPendingPrompt(question);
    setInspectedDocumentId(null);
    setActiveView("chat");
  }

  return (
    <Dialog
      open={documentId != null}
      onOpenChange={(next) => {
        if (!next) {
          setInspectedDocumentId(null);
          setChunkPage(1);
        }
      }}
    >
      <DialogContent className="flex max-h-[85svh] flex-col gap-4 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-8">
            <span>{detail?.document.title ?? "Document"}</span>
            <VersionBadge version={active?.versionNumber} />
            {active ? <StatusBadge status={active.status} /> : null}
          </DialogTitle>
          <DialogDescription>
            {active
              ? `${active.fileName} · ${formatBytes(active.fileSize)} · ${active.pageCount} ${active.pageCount === 1 ? "page" : "pages"}`
              : "Loading document details…"}
          </DialogDescription>
        </DialogHeader>

        {detailQuery.isLoading ? (
          <div className="flex flex-col gap-3 py-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : detail ? (
          <Tabs defaultValue="overview" className="flex min-h-0 flex-1 flex-col gap-3">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="chunks">Chunks ({totalChunks})</TabsTrigger>
              <TabsTrigger value="versions">Versions ({detail.versions.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
              {active?.summary ? (
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs font-medium text-muted-foreground">Summary</p>
                  <p className="text-sm leading-relaxed">{active.summary}</p>
                </div>
              ) : null}

              {(active?.keyTopics?.length ?? 0) > 0 ? (
                <div className="flex flex-col gap-1.5">
                  <p className="text-xs font-medium text-muted-foreground">Key topics</p>
                  <div className="flex flex-wrap gap-1.5">
                    {active!.keyTopics!.map((topic) => (
                      <Badge key={topic} variant="secondary">
                        {topic}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}

              {(active?.suggestedQuestions?.length ?? 0) > 0 ? (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-medium text-muted-foreground">Suggested questions</p>
                  <div className="flex flex-col gap-2">
                    {active!.suggestedQuestions!.map((question) => (
                      <Button
                        key={question}
                        variant="outline"
                        size="sm"
                        className="h-auto justify-start whitespace-normal text-left"
                        onClick={() => handleAskQuestion(question)}
                      >
                        <MessageSquareIcon data-icon="inline-start" />
                        {question}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}

              {active ? (
                <div className="flex justify-end pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={downloadingVersionId === active.id}
                    onClick={() => handleDownload(active.id, active.fileName)}
                  >
                    {downloadingVersionId === active.id ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <DownloadIcon data-icon="inline-start" />
                    )}
                    Download active file
                  </Button>
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="chunks" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
              {chunksQuery.isLoading ? (
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-24 w-full" />
                  <Skeleton className="h-24 w-full" />
                </div>
              ) : (chunksData?.chunks.length ?? 0) === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">No indexed chunks available.</p>
              ) : (
                <>
                  {chunksData!.chunks.map((chunk) => (
                    <div key={chunk.id} className="flex flex-col gap-2 rounded-lg border p-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">#{chunk.chunkIndex + 1}</Badge>
                        {chunk.pageNumber != null ? (
                          <Badge variant="outline">Page {chunk.pageNumber}</Badge>
                        ) : null}
                        <Badge variant="secondary">
                          {chunk.chunkType === "table" ? "Table" : "Text"}
                        </Badge>
                        {chunk.sectionTitle ? (
                          <span className="truncate text-xs text-muted-foreground">
                            {chunk.sectionTitle}
                          </span>
                        ) : null}
                      </div>
                      <Separator />
                      <Markdown text={chunk.content} />
                    </div>
                  ))}
                  {totalPages > 1 ? (
                    <div className="flex items-center justify-between pt-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={chunkPage <= 1}
                        onClick={() => setChunkPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </Button>
                      <span className="text-xs text-muted-foreground">
                        Page {chunkPage} of {totalPages}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={chunkPage >= totalPages}
                        onClick={() => setChunkPage((p) => Math.min(totalPages, p + 1))}
                      >
                        Next
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </TabsContent>

            <TabsContent value="versions" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
              {[...detail.versions]
                .filter((v): v is NonNullable<typeof v> => v != null)
                .sort((a, b) => b.versionNumber - a.versionNumber)
                .map((version) => (
                  <div
                    key={version.id}
                    className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <VersionBadge version={version.versionNumber} />
                        <StatusBadge status={version.status} />
                        <Badge variant={version.isActive ? "default" : "outline"}>
                          {version.isActive ? "Active in search" : "Superseded"}
                        </Badge>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {version.fileName} · {formatBytes(version.fileSize)} · {version.pageCount} pages ·{" "}
                        {formatDate(version.createdAt)}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={downloadingVersionId === version.id}
                      onClick={() => handleDownload(version.id, version.fileName)}
                    >
                      {downloadingVersionId === version.id ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <DownloadIcon data-icon="inline-start" />
                      )}
                      Download
                    </Button>
                  </div>
                ))}
            </TabsContent>
          </Tabs>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
