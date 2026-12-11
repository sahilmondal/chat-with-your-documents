"use client";

import Link from "next/link";
import { useGetApiAuthGetSession } from "@repo/ui-clients";
import { LayoutDashboardIcon } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeToggle } from "@/components/workspace/theme-toggle";

export function SiteHeader() {
  const { data, isLoading } = useGetApiAuthGetSession();
  const isLoggedIn = Boolean(data?.user);

  return (
    <header className="sticky top-0 z-20 border-b border-border/70 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-6 md:grid md:grid-cols-[1fr_auto_1fr]">
        <div className="flex items-center justify-start">
          <Link
            href="/"
            className="inline-flex items-center rounded-lg py-1 pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandLogo size="sm" />
          </Link>
        </div>

        <nav
          aria-label="Sections"
          className="hidden items-center justify-center gap-8 text-sm font-medium text-muted-foreground md:flex"
        >
          <Link href="#how-it-works" className="transition-colors hover:text-foreground">
            How it works
          </Link>
          <Link href="#guarantees" className="transition-colors hover:text-foreground">
            Guarantees
          </Link>
        </nav>

        <div className="flex items-center justify-end gap-2">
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
                Get started
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
