import { Badge } from "@/components/ui/badge";
import type { ConfidenceLevel, DocumentVersionStatus } from "@repo/ui-clients";

export function StatusBadge({ status }: { status: DocumentVersionStatus }) {
  if (status === "ready") return <Badge variant="secondary">Ready</Badge>;
  if (status === "processing") return <Badge variant="outline">Processing</Badge>;
  return <Badge variant="destructive">Failed</Badge>;
}

export function VersionBadge({ version }: { version: number | null | undefined }) {
  if (version == null) return null;
  return <Badge variant="outline">v{version}</Badge>;
}

const CONFIDENCE_LABEL: Record<Exclude<ConfidenceLevel, null>, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
  insufficient: "Insufficient evidence",
};

export function ConfidenceBadge({ confidence }: { confidence: ConfidenceLevel }) {
  if (!confidence) return null;
  if (confidence === "insufficient") {
    return <Badge variant="destructive">{CONFIDENCE_LABEL[confidence]}</Badge>;
  }
  return <Badge variant={confidence === "high" ? "default" : "secondary"}>{CONFIDENCE_LABEL[confidence]}</Badge>;
}
