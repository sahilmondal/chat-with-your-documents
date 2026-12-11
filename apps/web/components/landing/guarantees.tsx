import {
  HistoryIcon,
  LockIcon,
  QuoteIcon,
  SparklesIcon,
  TablePropertiesIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"

type Guarantee = {
  id: string
  icon: LucideIcon
  title: string
  summary: string
  detail: string
  spec: string
}

const GUARANTEES: Guarantee[] = [
  {
    id: "citations",
    icon: QuoteIcon,
    title: "Every claim carries a citation",
    summary: "Answers link to exact chunks, and DocLens refuses when evidence is missing.",
    detail:
      "Each grounded statement points at the stored chunk it came from: document, version, page, and section. When retrieval finds nothing relevant, you get a plain refusal instead of a confident guess.",
    spec: "[n] chips open the verbatim source · refusal rate tracked per answer",
  },
  {
    id: "tables",
    icon: TablePropertiesIcon,
    title: "Tables survive extraction",
    summary: "Coordinate-aware parsing rebuilds PDF tables as row-preserving Markdown.",
    detail:
      "Financial reports and spec sheets keep their structure: cell coordinates are resolved into aligned rows and columns before chunking, so a revenue table reads as a table when you ask about it.",
    spec: "row-preserving Markdown · Text and Table chunk types",
  },
  {
    id: "versions",
    icon: HistoryIcon,
    title: "New versions supersede old ones",
    summary: "Uploading v2 retires v1 from retrieval the moment processing finishes.",
    detail:
      "Versions are atomic: exactly one version is active per document, and only active versions are ever retrieved. Superseded text can never leak into an answer, but stays visible in history.",
    spec: "one active version per document · v1 marked superseded, never retrieved",
  },
  {
    id: "isolation",
    icon: LockIcon,
    title: "Your files stay yours",
    summary: "Every query, file, and embedding is scoped to its owner.",
    detail:
      "Documents, chunks, chat sessions, and uploads all carry their owner's identity, and every read filters on it. There is no shared pool to leak across and no way to ask about someone else's library.",
    spec: "owner-scoped queries, files, and embeddings",
  },
  {
    id: "briefs",
    icon: SparklesIcon,
    title: "Each document briefs itself",
    summary: "Uploads arrive with a summary, key topics, and starter questions.",
    detail:
      "Once processing completes, every document gets an auto-generated brief: what it covers, the topics inside, and questions worth asking. New uploads are approachable without reading forty pages first.",
    spec: "summary + topics + suggested questions on every Ready document",
  },
  {
    id: "deletion",
    icon: Trash2Icon,
    title: "Delete means deleted",
    summary: "Hard deletion removes database rows, embeddings, and source files.",
    detail:
      "Deleting a document cascades: versions, chunks, vectors, briefs, and the stored file are all removed. Nothing lingers in an index to resurface in a later answer.",
    spec: "cascading DB + vector + storage removal",
  },
]

export function Guarantees() {
  return (
    <div className="grid gap-10 lg:grid-cols-[320px_1fr] lg:items-start lg:gap-14">
      <div className="flex flex-col gap-3">
        <h2 className="text-3xl font-semibold tracking-tight text-balance">
          Six guarantees, kept by construction
        </h2>
        <p className="text-base leading-relaxed text-muted-foreground">
          Not policies or promises. Each one is enforced in the schema,
          retrieval query, and UI.
        </p>
      </div>
      <Accordion multiple defaultValue={["citations"]} className="border-t border-border">
        {GUARANTEES.map((g) => (
          <AccordionItem key={g.id} value={g.id} className="border-b border-border">
            <AccordionTrigger className="gap-4 py-5 hover:no-underline">
              <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-5">
                <span className="flex shrink-0 items-center gap-2.5 text-[15px] font-medium sm:w-64">
                  <g.icon aria-hidden className="size-4 shrink-0 text-primary" />
                  {g.title}
                </span>
                <span className="text-sm font-normal text-muted-foreground">{g.summary}</span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-5">
              <div className="flex flex-col gap-2 sm:pl-6.5">
                <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{g.detail}</p>
                <p className="font-mono text-xs text-muted-foreground/80">{g.spec}</p>
              </div>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  )
}
