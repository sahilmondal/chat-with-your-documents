"use client";

import Link from "next/link";
import { useGetApiAuthGetSession } from "@repo/ui-clients";
import { ArrowRightIcon, LayoutDashboardIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Hero() {
  const { data } = useGetApiAuthGetSession();
  const isLoggedIn = Boolean(data?.user);

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
        Ask your documents. Verify every line.
      </h1>
      <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
        Upload private contracts, manuals, and table-heavy PDFs. DocLens answers
        in plain language and pins every claim to the exact page it came from.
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
  );
}
