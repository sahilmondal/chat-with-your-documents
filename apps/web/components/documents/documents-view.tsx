"use client";

import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetApiDocumentsIdQueryKey,
  getGetApiDocumentsQueryKey,
  useDeleteApiDocumentsId,
  useGetApiDocuments,
  usePostApiDocuments,
  usePostApiDocumentsIdVersions,
  type DocumentListItem,
} from "@repo/ui-clients";
import {
  ChevronUpIcon,
  FileTextIcon,
  HistoryIcon,
  MessageSquareIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { cn } from "cn";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Orb } from "@/components/ui/thinking-orbs";
import { toast } from "@/components/ui/toast";
import { StatusBadge, VersionBadge } from "@/components/documents/document-badges";
import { apiErrorMessage } from "@/lib/api-error";
import { formatBytes, formatDate } from "@/lib/format";
import { useWorkspaceStore } from "@/stores/use-workspace-store";

const ACCEPT_EXTENSIONS = ".pdf,.docx,.csv,.md,.txt";

export function DocumentsView() {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const versionInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [uploadExpanded, setUploadExpanded] = useState(false);
  const [versionTargetId, setVersionTargetId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentListItem | null>(null);

  const selectedDocumentIds = useWorkspaceStore((state) => state.selectedDocumentIds);
  const setSelectedDocumentIds = useWorkspaceStore((state) => state.setSelectedDocumentIds);
  const setInspectedDocumentId = useWorkspaceStore((state) => state.setInspectedDocumentId);
  const setActiveView = useWorkspaceStore((state) => state.setActiveView);
  const setPendingPrompt = useWorkspaceStore((state) => state.setPendingPrompt);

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
  const uploadDoc = usePostApiDocuments();
  const uploadVersion = usePostApiDocumentsIdVersions();
  const deleteDoc = useDeleteApiDocumentsId();

  const documents = documentsQuery.data ?? [];
  const readyCount = documents.filter((d) => d.activeVersion?.status === "ready").length;
  const processingCount = documents.filter(
    (d) => d.latestVersion?.status === "processing" || d.activeVersion?.status === "processing",
  ).length;
  const showUploadCard = uploadExpanded || documents.length === 0;

  function pickFile(file: File | null) {
    if (!file) return;
    setSelectedFile(file);
    if (!title.trim()) setTitle(file.name);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    pickFile(file);
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFile) return;
    try {
      const detail = await uploadDoc.mutateAsync({
        data: {
          file: selectedFile,
          title: title.trim() || undefined,
          replaceExisting: replaceExisting ? "true" : "false",
        },
      });
      const latest = detail.versions[detail.versions.length - 1] ?? detail.activeVersion;
      const queued = latest?.status === "processing";
      toast.add({
        title: queued ? "Queued for indexing" : "Document indexed",
        description: queued
          ? `${detail.document.title} (v${latest?.versionNumber ?? 1}) is processing in the background.`
          : `${detail.document.title} (v${detail.activeVersion?.versionNumber ?? 1}) is ready.`,
        type: "success",
      });
      setSelectedFile(null);
      setTitle("");
      setUploadExpanded(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await queryClient.invalidateQueries({ queryKey: getGetApiDocumentsQueryKey() });
    } catch (cause) {
      toast.add({ title: "Upload failed", description: apiErrorMessage(cause, "Try again."), type: "error" });
    }
  }

  async function handleVersionFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const targetId = versionTargetId;
    event.target.value = "";
    setVersionTargetId(null);
    if (!file || !targetId) return;
    try {
      const detail = await uploadVersion.mutateAsync({ id: targetId, data: { file } });
      const latest = detail.versions[detail.versions.length - 1] ?? detail.activeVersion;
      const queued = latest?.status === "processing";
      toast.add({
        title: queued ? "New version queued" : "New version activated",
        description: queued
          ? `${detail.document.title} v${latest?.versionNumber ?? "?"} is indexing; the active version stays live until ready.`
          : `${detail.document.title} is now at v${detail.activeVersion?.versionNumber ?? "?"}. Prior versions are excluded from search.`,
        type: "success",
      });
      await queryClient.invalidateQueries({ queryKey: getGetApiDocumentsQueryKey() });
      await queryClient.invalidateQueries({ queryKey: getGetApiDocumentsIdQueryKey(targetId) });
    } catch (cause) {
      toast.add({ title: "Version upload failed", description: apiErrorMessage(cause, "Try again."), type: "error" });
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    try {
      await deleteDoc.mutateAsync({ id });
      if (selectedDocumentIds.includes(id)) {
        setSelectedDocumentIds(selectedDocumentIds.filter((item) => item !== id));
      }
      if (useWorkspaceStore.getState().inspectedDocumentId === id) {
        setInspectedDocumentId(null);
      }
      toast.add({
        title: "Document deleted",
        description: `${deleteTarget.title} and all indexed chunks were permanently removed.`,
        type: "success",
      });
      setDeleteTarget(null);
      await queryClient.invalidateQueries({ queryKey: getGetApiDocumentsQueryKey() });
    } catch (cause) {
      toast.add({ title: "Delete failed", description: apiErrorMessage(cause, "Try again."), type: "error" });
    }
  }

  function handleAskSuggested(docId: string, question: string) {
    setSelectedDocumentIds([docId]);
    setPendingPrompt(question);
    setActiveView("chat");
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <h1 className="text-lg font-semibold tracking-tight">Document library</h1>
            <p className="text-sm text-muted-foreground">
              {documents.length === 0
                ? "Upload contracts, reports, or tables to ground your workspace."
                : `${readyCount} ready for search across ${documents.length} ${documents.length === 1 ? "document" : "documents"}.`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {processingCount > 0 ? (
              <Badge variant="outline" className="gap-1.5">
                <Orb state="compacting" size={14} className="text-primary" />
                <span className="shimmer">{processingCount} indexing</span>
              </Badge>
            ) : null}
            {documents.length > 0 ? (
              <Button
                variant={showUploadCard ? "outline" : "default"}
                size="sm"
                onClick={() => setUploadExpanded((v) => !v)}
              >
                {showUploadCard ? (
                  <>
                    <ChevronUpIcon data-icon="inline-start" />
                    Hide uploader
                  </>
                ) : (
                  <>
                    <PlusIcon data-icon="inline-start" />
                    Upload document
                  </>
                )}
              </Button>
            ) : null}
          </div>
        </div>

        {showUploadCard ? (
          <Card>
            <CardHeader>
              <CardTitle>Upload document</CardTitle>
              <CardDescription>
                PDF (table-aware), DOCX, CSV, Markdown, or plain text up to 25 MB.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleUpload}>
                <FieldGroup>
                  <div
                    onDragOver={(event) => {
                      event.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={handleDrop}
                    className={cn(
                      "flex flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed p-6 text-center transition-colors",
                      dragging ? "border-primary bg-accent/50" : "border-border bg-muted/20",
                    )}
                  >
                    <UploadIcon className="size-6 text-muted-foreground" />
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-medium">
                        {selectedFile ? selectedFile.name : "Drop a file here, or browse"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {selectedFile ? formatBytes(selectedFile.size) : "PDF, DOCX, CSV, MD, TXT"}
                      </p>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept={ACCEPT_EXTENSIONS}
                      className="sr-only"
                      onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Choose file
                    </Button>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="doc-title">Document title</FieldLabel>
                      <Input
                        id="doc-title"
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder="Optional — defaults to filename"
                        maxLength={255}
                      />
                    </Field>
                    <Field orientation="horizontal" className="items-center self-end pb-1.5">
                      <Checkbox
                        id="replace-existing"
                        checked={replaceExisting}
                        onCheckedChange={(checked) => setReplaceExisting(Boolean(checked))}
                      />
                      <div className="flex flex-col gap-0.5">
                        <FieldLabel htmlFor="replace-existing">Update matching document version</FieldLabel>
                        <FieldDescription>
                          If a document has the same title, upload as the next version.
                        </FieldDescription>
                      </div>
                    </Field>
                  </div>

                  <div className="flex justify-end">
                    <Button type="submit" disabled={!selectedFile || uploadDoc.isPending}>
                      {uploadDoc.isPending ? (
                        <Spinner data-icon="inline-start" />
                      ) : (
                        <UploadIcon data-icon="inline-start" />
                      )}
                      {uploadDoc.isPending ? "Indexing…" : "Upload & index"}
                    </Button>
                  </div>
                </FieldGroup>
              </form>
            </CardContent>
          </Card>
        ) : null}

        <input
          ref={versionInputRef}
          type="file"
          accept={ACCEPT_EXTENSIONS}
          className="sr-only"
          onChange={handleVersionFileChange}
        />

        {documentsQuery.isLoading ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-36 w-full rounded-xl" />
            <Skeleton className="h-36 w-full rounded-xl" />
          </div>
        ) : documents.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileTextIcon />
              </EmptyMedia>
              <EmptyTitle>No documents yet</EmptyTitle>
              <EmptyDescription>
                Upload a contract, policy, report, or CSV above to generate an instant summary and
                chat with cited sources.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col gap-4">
            {documents.map((doc) => {
              const active = doc.activeVersion;
              const latest = doc.latestVersion ?? active;
              const pendingNewVersion =
                latest && active && latest.id !== active.id ? latest : null;
              const display = active ?? latest;
              const isUploadingVersion = uploadVersion.isPending && versionTargetId === doc.id;
              return (
                <Card key={doc.id} className="transition-colors hover:border-foreground/20">
                  <CardHeader>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {display?.status === "processing" ? (
                            <Orb state="compacting" size={16} className="text-primary" />
                          ) : null}
                          <CardTitle className="truncate">{doc.title}</CardTitle>
                          <VersionBadge version={display?.versionNumber} />
                          {display ? <StatusBadge status={display.status} /> : null}
                          {pendingNewVersion ? (
                            <Badge variant="outline">
                              v{pendingNewVersion.versionNumber}: {pendingNewVersion.status}
                            </Badge>
                          ) : null}
                        </div>
                        <CardDescription className="font-mono text-xs tabular-nums">
                          {display
                            ? `${display.fileName} · ${formatBytes(display.fileSize)} · ${display.pageCount} ${display.pageCount === 1 ? "page" : "pages"} · ${doc.versionCount} ${doc.versionCount === 1 ? "version" : "versions"} · Updated ${formatDate(doc.updatedAt)}`
                            : `Updated ${formatDate(doc.updatedAt)}`}
                        </CardDescription>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setInspectedDocumentId(doc.id)}
                        >
                          <HistoryIcon data-icon="inline-start" />
                          Inspect
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={uploadVersion.isPending}
                          onClick={() => {
                            setVersionTargetId(doc.id);
                            versionInputRef.current?.click();
                          }}
                        >
                          {isUploadingVersion ? (
                            <Spinner data-icon="inline-start" />
                          ) : (
                            <UploadIcon data-icon="inline-start" />
                          )}
                          New version
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => setDeleteTarget(doc)}
                        >
                          <Trash2Icon data-icon="inline-start" />
                          Delete
                        </Button>
                      </div>
                    </div>
                  </CardHeader>

                  {active?.summary || (active?.keyTopics?.length ?? 0) > 0 || (active?.suggestedQuestions?.length ?? 0) > 0 ? (
                    <CardContent className="flex flex-col gap-4">
                      {active?.summary ? (
                        <p className="text-sm leading-relaxed text-muted-foreground">{active.summary}</p>
                      ) : null}

                      {(active?.keyTopics?.length ?? 0) > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {active!.keyTopics!.map((topic) => (
                            <Badge key={topic} variant="secondary">
                              {topic}
                            </Badge>
                          ))}
                        </div>
                      ) : null}

                      {(active?.suggestedQuestions?.length ?? 0) > 0 ? (
                        <div className="flex flex-col gap-2">
                          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                            <SparklesIcon className="size-3.5 text-primary" />
                            Suggested questions
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {active!.suggestedQuestions!.map((question) => (
                              <Button
                                key={question}
                                variant="outline"
                                size="sm"
                                className="h-auto whitespace-normal text-left"
                                onClick={() => handleAskSuggested(doc.id, question)}
                              >
                                <MessageSquareIcon data-icon="inline-start" />
                                {question}
                              </Button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </CardContent>
                  ) : null}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <AlertDialog open={deleteTarget != null} onOpenChange={(next) => (!next ? setDeleteTarget(null) : undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Permanently delete document?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{deleteTarget?.title}&rdquo;, all {deleteTarget?.versionCount ?? 1} version(s),
              all indexed chunks and vector embeddings, and stored source files will be permanently
              removed and can never be retrieved again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleteDoc.isPending}
            >
              {deleteDoc.isPending ? <Spinner data-icon="inline-start" /> : null}
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
