"use client";

import { useState } from "react";
import {
  getApiDocumentsIdVersionsVersionIdFile,
  useGetApiDocuments,
  useGetApiDocumentsId,
  useGetApiDocumentsIdChunks,
} from "@repo/ui-clients";
import { DownloadIcon, FileTextIcon, QuoteIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { Markdown } from "@/components/chat/markdown";
import { apiErrorMessage } from "@/lib/api-error";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

export async function downloadDocumentFile(
  documentId: string,
  versionId: string,
  fileName: string,
): Promise<void> {
  const blob = await getApiDocumentsIdVersionsVersionIdFile(documentId, versionId);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SourceInspector() {
  const citation = useWorkspaceStore((state) => state.inspectedCitation);
  const open = useWorkspaceStore((state) => state.inspectorOpen);
  const closeInspector = useWorkspaceStore((state) => state.closeInspector);
  const setInspectedDocumentId = useWorkspaceStore((state) => state.setInspectedDocumentId);
  const [downloading, setDownloading] = useState(false);

  const docsQuery = useGetApiDocuments();
  const detailQuery = useGetApiDocumentsId(citation?.documentId ?? "", {
    query: { enabled: open && citation != null },
  });
  const chunksQuery = useGetApiDocumentsIdChunks(
    citation?.documentId ?? "",
    { versionId: citation?.versionId, pageSize: 100 },
    { query: { enabled: open && citation != null } },
  );

  const doc = docsQuery.data?.find((item) => item.id === citation?.documentId);
  const version = detailQuery.data?.versions.find((item) => item?.id === citation?.versionId) ?? null;
  const matchedChunk = chunksQuery.data?.chunks.find((item) => item.id === citation?.chunkId);

  async function handleDownload() {
    if (!citation) return;
    setDownloading(true);
    try {
      const fileName = version?.fileName ?? doc?.activeVersion?.fileName ?? "document";
      await downloadDocumentFile(citation.documentId, citation.versionId, fileName);
    } catch (cause) {
      toast.add({ title: "Download failed", description: apiErrorMessage(cause, "Try again."), type: "error" });
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={(next) => (!next ? closeInspector() : undefined)}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-lg">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="flex items-center gap-2 pr-8">
            <QuoteIcon className="size-4 shrink-0 text-primary" />
            Source [{citation?.index ?? "?"}]
          </SheetTitle>
          <SheetDescription className="truncate font-mono text-xs">
            {doc?.title ?? detailQuery.data?.document.title ?? "Document excerpt"}
          </SheetDescription>
        </SheetHeader>

        {citation ? (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
            <div className="flex flex-wrap items-center gap-1.5">
              {version ? <Badge variant="secondary">v{version.versionNumber}</Badge> : null}
              {citation.pageNumber != null ? <Badge variant="outline">Page {citation.pageNumber}</Badge> : null}
              {matchedChunk ? (
                <Badge variant="outline">{matchedChunk.chunkType === "table" ? "Table" : "Text"}</Badge>
              ) : null}
              {citation.sectionTitle ? (
                <Badge variant="outline" className="max-w-full truncate">
                  {citation.sectionTitle}
                </Badge>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium text-muted-foreground">Quoted excerpt</p>
              <blockquote className="border-l-2 border-primary pl-3 text-sm leading-relaxed text-muted-foreground">
                {citation.quote}
              </blockquote>
            </div>

            <Separator />

            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium text-muted-foreground">Stored chunk</p>
              {chunksQuery.isLoading ? (
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-24 w-full" />
                </div>
              ) : matchedChunk ? (
                <div className="rounded-lg border bg-muted/30 p-3">
                  <Markdown text={matchedChunk.content} />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{citation.quote}</p>
              )}
            </div>
          </div>
        ) : null}

        {citation ? (
          <SheetFooter className="flex-row border-t">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => {
                setInspectedDocumentId(citation.documentId);
                closeInspector();
              }}
            >
              <FileTextIcon data-icon="inline-start" />
              Inspect document
            </Button>
            <Button className="flex-1" onClick={handleDownload} disabled={downloading}>
              {downloading ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
              Original file
            </Button>
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
