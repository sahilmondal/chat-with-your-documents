const STAGES = [
  {
    step: "Step 1",
    title: "Upload",
    detail: "Drop in PDF, DOCX, CSV, MD, or TXT. Files are stored privately under your account.",
  },
  {
    step: "Step 2",
    title: "Table-preserving chunking",
    detail: "Prose and tables are chunked with coordinates intact, then embedded with Gemini.",
  },
  {
    step: "Step 3",
    title: "Hybrid retrieval",
    detail: "pgvector similarity and full-text search fuse with RRF over your active versions only.",
  },
  {
    step: "Step 4",
    title: "Grounded streaming answer",
    detail: "Gemini streams a response pinned to retrieved chunks, each with a verified citation.",
  },
] as const

export function Pipeline() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex max-w-2xl flex-col gap-3">
        <h2 className="text-3xl font-semibold tracking-tight text-balance">How the pipeline works</h2>
        <p className="leading-relaxed text-muted-foreground">
          Four stages from upload to verified answer. Nothing crosses accounts,
          and superseded versions never enter retrieval.
        </p>
      </div>
      <ol className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
        {STAGES.map((stage) => (
          <li key={stage.title} className="flex flex-col gap-2 bg-background p-6">
            <p className="font-mono text-xs text-primary">{stage.step}</p>
            <p className="text-[15px] font-medium">{stage.title}</p>
            <p className="text-sm leading-relaxed text-muted-foreground">{stage.detail}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}
