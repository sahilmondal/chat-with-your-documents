"use client";

import Link from "next/link";
import { useGetApiAuthGetSession } from "@repo/ui-clients";
import { LayoutDashboardIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Hero() {
  const { data } = useGetApiAuthGetSession();
  const isLoggedIn = Boolean(data?.user);

  return (
    <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-end lg:gap-12">
      <h1 className="text-4xl leading-[1.06] font-semibold tracking-[-0.03em] text-balance sm:text-5xl lg:text-[3.5rem]">
        Ask your documents.
        <br />
        Verify every line.
      </h1>

      <div className="flex flex-col gap-5">
        <p className="text-base leading-relaxed text-muted-foreground sm:text-[17px]">
          Upload private contracts, financial reports, and table-heavy PDFs.
          DocLens streams plain-language answers pinned to the exact source page
          and row.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          {isLoggedIn ? (
            <Button size="lg" nativeButton={false} render={<Link href="/app" />}>
              <LayoutDashboardIcon data-icon="inline-start" />
              Open Dashboard
            </Button>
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

        <p className="text-xs text-muted-foreground">
          Supports PDF (table-aware), DOCX, CSV, Markdown, and plain text.
        </p>
      </div>
    </div>
  );
}
