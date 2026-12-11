"use client";

import Link from "next/link";
import { useGetApiAuthGetSession } from "@repo/ui-clients";
import { ArrowRightIcon, LayoutDashboardIcon } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeToggle } from "@/components/workspace/theme-toggle";

export function SiteHeader() {
  const { data, isLoading } = useGetApiAuthGetSession();
  const isLoggedIn = Boolean(data?.user);

  return (
    <header className="sticky top-0 z-20 border-b border-border/80 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-6">
        <Link href="/" className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <BrandLogo size="sm" />
        </Link>

        <nav aria-label="Sections" className="hidden items-center gap-6 text-sm text-muted-foreground sm:flex">
          <Link href="#how-it-works" className="transition-colors hover:text-foreground">
            How it works
          </Link>
          <Link href="#guarantees" className="transition-colors hover:text-foreground">
            Guarantees
          </Link>
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {isLoading ? (
            <Skeleton className="h-8 w-28 rounded-lg" />
          ) : isLoggedIn ? (
            <Button size="sm" nativeButton={false} render={<Link href="/app" />}>
              <LayoutDashboardIcon data-icon="inline-start" />
              Dashboard
            </Button>
          ) : (
            <>
              <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/login" />}>
                Sign in
              </Button>
              <Button size="sm" nativeButton={false} render={<Link href="/signup" />}>
                Open workspace
                <ArrowRightIcon data-icon="inline-end" />
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
