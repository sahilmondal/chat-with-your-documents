"use client";

import Link from "next/link";
import { useGetApiAuthGetSession } from "@repo/ui-clients";
import { LayoutDashboardIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Orb } from "@/components/ui/thinking-orbs";

export function Hero() {
  const { data } = useGetApiAuthGetSession();
  const isLoggedIn = Boolean(data?.user);

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
      <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/80 px-3.5 py-1 text-xs font-medium text-muted-foreground shadow-2xs backdrop-blur-xs">
        <Orb state="searching" variant="lighthouse" size={14} className="text-primary" />
        <span>Grounded retrieval across private files</span>
      </div>

      <h1 className="text-4xl leading-[1.05] font-semibold tracking-[-0.035em] text-balance text-foreground sm:text-5xl lg:text-[3.75rem]">
        Ask your documents. Verify every line.
      </h1>

      <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
        Upload private contracts, financial reports, and table-heavy PDFs.
        DocLens streams plain-language answers pinned to the exact page and
        stored chunk.
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        {isLoggedIn ? (
          <>
            <Button size="lg" nativeButton={false} render={<Link href="/app" />}>
              <LayoutDashboardIcon data-icon="inline-start" />
              Open Dashboard
            </Button>
            <Button variant="outline" size="lg" nativeButton={false} render={<Link href="#how-it-works" />}>
              How it works
            </Button>
          </>
        ) : (
          <>
            <Button size="lg" nativeButton={false} render={<Link href="/signup" />}>
              <UploadIcon data-icon="inline-start" />
              Start uploading
            </Button>
            <Button variant="outline" size="lg" nativeButton={false} render={<Link href="/login" />}>
              Sign in
            </Button>
          </>
        )}
      </div>

      <p className="text-xs text-muted-foreground/80">
        PDF (table-aware) · DOCX · CSV · Markdown · Plain text
      </p>
    </div>
  );
}
