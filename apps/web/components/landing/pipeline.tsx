const STAGES = [
  {
    step: "01",
    title: "Upload privately",
    detail: "Drop in PDF, DOCX, CSV, MD, or TXT. Files stay isolated under your account.",
  },
  {
    step: "02",
    title: "Preserve tables",
    detail: "Coordinate-aware PDF parsing keeps table rows and headers intact before chunking.",
  },
  {
    step: "03",
    title: "Hybrid retrieval",
    detail: "Vector similarity and full-text search fuse over active document versions only.",
  },
  {
    step: "04",
    title: "Verify every claim",
    detail: "Answers stream with clickable citations linked to the verbatim stored chunk.",
  },
] as const;

export function Pipeline() {
  return (
    <div className="flex flex-col gap-10">
      <div className="flex max-w-2xl flex-col gap-3">
        <h2 className="text-3xl font-semibold tracking-tight text-balance">
          How the pipeline works
        </h2>
        <p className="text-base leading-relaxed text-muted-foreground">
          Four deterministic stages from file upload to verified answer. Nothing
          crosses accounts, and superseded versions never enter retrieval.
        </p>
      </div>

      <ol className="grid divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        {STAGES.map((stage) => (
          <li key={stage.step} className="flex flex-col gap-2.5 p-6">
            <span className="font-mono text-xs font-medium text-primary">{stage.step}</span>
            <h3 className="text-[15px] font-semibold tracking-tight">{stage.title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{stage.detail}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
