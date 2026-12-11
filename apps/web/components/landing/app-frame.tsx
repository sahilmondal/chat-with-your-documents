"use client"

import { useState } from "react"
import { BanIcon, CircleCheckIcon, QuoteIcon } from "lucide-react"
import { cn } from "cn"

import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Orb } from "@/components/ui/thinking-orbs"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

type AnswerPart = string | { cite: number }

type AnswerBlock =
  | { kind: "text"; parts: AnswerPart[] }
  | { kind: "table"; head: string[]; rows: string[][]; caption: string }

type Citation = {
  doc: string
  version: string
  versionNote?: string
  page: string
  section: string
  match: "Table" | "Text"
  quote: string
}

type Sample = {
  id: string
  tab: string
  docMeta: string
  question: string
  blocks: AnswerBlock[]
  citations: Citation[]
}

const SAMPLES: Sample[] = [
  {
    id: "revenue",
    tab: "Q3 revenue table",
    docMeta: "Q3-2025-financial-report.pdf",
    question: "What was Q3 revenue by segment, and which segment grew fastest?",
    blocks: [
      {
        kind: "text",
        parts: [
          "Cloud services led Q3 at $4.2M, up 18% quarter over quarter",
          { cite: 0 },
          ", ahead of hardware at $2.9M",
          { cite: 1 },
          ". Cloud was the fastest-growing segment for the third quarter in a row.",
        ],
      },
      {
        kind: "table",
        head: ["Segment", "Q3 revenue", "QoQ growth"],
        rows: [
          ["Cloud services", "$4.2M", "+18%"],
          ["Hardware", "$2.9M", "+6%"],
          ["Support contracts", "$1.1M", "+3%"],
        ],
        caption: "Table reconstructed from page 7, rows preserved",
      },
    ],
    citations: [
      {
        doc: "Q3-2025-financial-report.pdf",
        version: "v3",
        page: "Page 7",
        section: "Revenue by segment",
        match: "Table",
        quote: "Cloud services — Q3 revenue $4.2M — QoQ growth +18%. Hardware — Q3 revenue $2.9M — QoQ growth +6%.",
      },
      {
        doc: "Q3-2025-financial-report.pdf",
        version: "v3",
        page: "Page 8",
        section: "Management commentary",
        match: "Text",
        quote: "Cloud services revenue grew 18% quarter over quarter, marking the third consecutive quarter as the fastest-growing segment.",
      },
    ],
  },
  {
    id: "sla",
    tab: "Vendor SLA contract",
    docMeta: "vendor-sla-acme.pdf",
    question: "What remedy applies if uptime drops below 99.9%?",
    blocks: [
      {
        kind: "text",
        parts: [
          "Service credits of 10% of monthly fees apply for each 0.1 point below 99.9%, capped at 30%",
          { cite: 0 },
          ". Uptime is measured over a calendar month, excluding scheduled maintenance",
          { cite: 1 },
          ".",
        ],
      },
    ],
    citations: [
      {
        doc: "vendor-sla-acme.pdf",
        version: "v2",
        versionNote: "v1 superseded",
        page: "Page 4",
        section: "Section 5.2 — Service credits",
        match: "Text",
        quote: "If monthly uptime falls below 99.9%, Customer shall receive service credits equal to 10% of monthly fees per 0.1 point of shortfall, up to a maximum of 30%.",
      },
      {
        doc: "vendor-sla-acme.pdf",
        version: "v2",
        versionNote: "v1 superseded",
        page: "Page 4",
        section: "Section 5.1 — Measurement window",
        match: "Text",
        quote: "Uptime is measured over each calendar month. Scheduled maintenance windows, announced at least 72 hours in advance, are excluded.",
      },
    ],
  },
  {
    id: "refusal",
    tab: "Out-of-scope question",
    docMeta: "All active documents",
    question: "What is our competitor's pricing for next quarter?",
    blocks: [
      {
        kind: "text",
        parts: ["I couldn't find this in your documents."],
      },
      {
        kind: "text",
        parts: [
          "None of your uploaded files mention competitor pricing. Upload a document that covers it, or ask about something already in your library.",
        ],
      },
    ],
    citations: [],
  },
]

function CitationChip({
  index,
  selected,
  onSelect,
}: {
  index: number
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`Show source ${index + 1}`}
      className={cn(
        "mx-0.5 inline-flex h-5 min-w-5 cursor-pointer items-center justify-center rounded-md border px-1 align-baseline font-mono text-[11px] font-medium transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50",
        selected
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-muted text-muted-foreground hover:border-primary/50 hover:text-foreground"
      )}
    >
      [{index + 1}]
    </button>
  )
}

export function AppFrame() {
  const [sampleId, setSampleId] = useState(SAMPLES[0].id)
  const [citationIndex, setCitationIndex] = useState(0)

  const sample = SAMPLES.find((s) => s.id === sampleId) ?? SAMPLES[0]
  const citation = sample.citations[citationIndex]

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
      <div className="flex flex-col gap-3 border-b border-border bg-muted/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={sampleId} onValueChange={(value) => { setSampleId(value); setCitationIndex(0) }}>
          <TabsList aria-label="Sample document queries">
            {SAMPLES.map((s) => (
              <TabsTrigger key={s.id} value={s.id}>
                {s.tab}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Badge variant="outline" className="w-fit shrink-0 gap-1.5 font-normal">
          <Orb state="base" size={14} className="text-primary" />
          Interactive preview
        </Badge>
      </div>

      <div className="grid md:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col gap-5 p-5 sm:p-6">
          <div className="flex flex-col gap-2">
            <p className="font-mono text-xs text-muted-foreground">{sample.docMeta}</p>
            <p className="text-[15px] font-medium text-balance">{sample.question}</p>
          </div>
          <Separator />
          <div className="flex flex-col gap-4 text-[15px] leading-relaxed">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Orb state="base" size={18} className="text-primary" />
              DocLens
            </div>
            {sample.blocks.map((block, i) =>
              block.kind === "table" ? (
                <figure key={i} className="flex flex-col gap-2">
                  <div className="overflow-hidden rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          {block.head.map((h) => (
                            <TableHead key={h}>{h}</TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {block.rows.map((row) => (
                          <TableRow key={row.join("|")}>
                            {row.map((cell, j) => (
                              <TableCell key={j} className={j === 0 ? "font-medium" : undefined}>
                                {cell}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <figcaption className="font-mono text-xs text-muted-foreground">
                    {block.caption}
                  </figcaption>
                </figure>
              ) : (
                <p key={i} className={sample.citations.length === 0 && i === 0 ? "font-medium" : undefined}>
                  {block.parts.map((part, j) =>
                    typeof part === "string" ? (
                      <span key={j}>{part}</span>
                    ) : (
                      <CitationChip
                        key={j}
                        index={part.cite}
                        selected={citationIndex === part.cite}
                        onSelect={() => setCitationIndex(part.cite)}
                      />
                    )
                  )}
                </p>
              )
            )}
          </div>
        </div>

        <aside
          aria-label="Source inspector"
          className="flex flex-col gap-4 border-t border-border bg-muted/40 p-5 sm:p-6 md:border-t-0 md:border-l"
        >
          <div className="flex items-center gap-2 text-sm font-medium">
            <QuoteIcon aria-hidden className="size-4 text-primary" />
            Source inspector
          </div>
          {citation ? (
            <div className="flex flex-col gap-3">
              <p className="truncate font-mono text-xs text-muted-foreground" title={citation.doc}>
                {citation.doc}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary">{citation.version}</Badge>
                {citation.versionNote ? (
                  <Badge variant="outline" className="text-muted-foreground">
                    {citation.versionNote}
                  </Badge>
                ) : null}
                <Badge variant="outline">{citation.match}</Badge>
              </div>
              <p className="font-mono text-xs text-muted-foreground">
                {citation.page} · {citation.section}
              </p>
              <blockquote className="border-l-2 border-primary pl-3 text-sm leading-relaxed">
                {citation.quote}
              </blockquote>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CircleCheckIcon aria-hidden className="size-3.5 text-primary" />
                Verified against the stored chunk
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <BanIcon aria-hidden className="size-5 text-muted-foreground" />
              <p className="text-sm font-medium">No sources retrieved</p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Nothing in your library supports an answer, so DocLens refused
                to answer rather than guess.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
