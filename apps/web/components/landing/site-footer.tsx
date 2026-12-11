"use client";

import Link from "next/link";
import { useGetApiAuthGetSession } from "@repo/ui-clients";
import { LayoutDashboardIcon, UploadIcon } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";

export function SiteFooter() {
  const { data } = useGetApiAuthGetSession();
  const isLoggedIn = Boolean(data?.user);

  return (
    <footer className="border-t border-border bg-muted/20">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-6 py-16">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex max-w-xl flex-col gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              Bring your hardest PDF.
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              The one with merged cells and scanned appendices. Upload it, ask
              what it says, and check every answer against the source page.
            </p>
          </div>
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
        </div>

        <div className="flex flex-col gap-4 border-t border-border pt-8 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href="/"
            className="w-fit rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandLogo size="sm" />
          </Link>
          <p className="font-mono text-xs text-muted-foreground">
            Next.js · Express · PostgreSQL + pgvector · Better Auth · Google Gemini
          </p>
        </div>
      </div>
    </footer>
  );
}
