"use client";

import Link from "next/link";
import { useGetApiAuthGetSession } from "@repo/ui-clients";
import { ArrowRightIcon, LayoutDashboardIcon, UploadIcon } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";

export function SiteFooter() {
  const { data } = useGetApiAuthGetSession();
  const isLoggedIn = Boolean(data?.user);

  return (
    <footer className="border-t border-border bg-muted/20">
      <div className="mx-auto flex max-w-6xl flex-col gap-12 px-6 py-16">
        <div className="flex max-w-2xl flex-col gap-6">
          <h2 className="text-3xl font-semibold tracking-tight text-balance">
            Bring your hardest PDF.
          </h2>
          <p className="leading-relaxed text-muted-foreground">
            The one with the merged cells and the scanned appendix. Upload it,
            ask what it actually says, and check every answer against the page.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {isLoggedIn ? (
              <Button size="lg" className="w-full sm:w-auto" nativeButton={false} render={<Link href="/app" />}>
                <LayoutDashboardIcon data-icon="inline-start" />
                Open Dashboard
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
            ) : (
              <>
                <Button size="lg" className="w-full sm:w-auto" nativeButton={false} render={<Link href="/signup" />}>
                  <UploadIcon data-icon="inline-start" />
                  Start uploading
                </Button>
                <Button variant="outline" size="lg" className="w-full sm:w-auto" nativeButton={false} render={<Link href="/login" />}>
                  Sign in
                </Button>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-4 border-t border-border pt-8 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/" className="w-fit rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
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
