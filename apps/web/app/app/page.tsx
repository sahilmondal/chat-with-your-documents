"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useGetApiAuthGetSession } from "@repo/ui-clients";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

function WorkspaceSkeleton() {
  return (
    <div className="flex min-h-svh gap-4 p-4">
      <Skeleton className="hidden w-64 shrink-0 md:block" />
      <div className="flex flex-1 flex-col gap-4">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-2/3" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  );
}

export default function AppPage() {
  const router = useRouter();
  const { data, isLoading } = useGetApiAuthGetSession();

  useEffect(() => {
    if (!isLoading && !data) router.replace("/login");
  }, [data, isLoading, router]);

  if (isLoading || !data) return <WorkspaceSkeleton />;
  return <WorkspaceShell />;
}
