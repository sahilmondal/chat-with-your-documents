"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useGetApiAuthGetSession } from "@repo/ui-clients";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthStore } from "@/stores/use-auth-store";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

function WorkspaceSkeleton() {
  return (
    <div className="flex h-svh gap-4 overflow-hidden p-4">
      <Skeleton className="hidden w-64 shrink-0 rounded-xl md:block" />
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <Skeleton className="h-13 w-full rounded-xl" />
        <div className="flex flex-1 flex-col justify-center gap-4 px-8">
          <Skeleton className="mx-auto h-16 w-16 rounded-2xl" />
          <Skeleton className="mx-auto h-8 w-64" />
          <Skeleton className="mx-auto h-4 w-80" />
        </div>
        <Skeleton className="mx-auto h-24 w-full max-w-3xl rounded-3xl" />
      </div>
    </div>
  );
}

export default function AppPage() {
  const router = useRouter();
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const { data, isLoading } = useGetApiAuthGetSession();

  useEffect(() => {
    if (!isLoading && !data) {
      clearAuth();
      router.replace("/login");
    }
  }, [clearAuth, data, isLoading, router]);

  if (isLoading || !data) return <WorkspaceSkeleton />;
  return <WorkspaceShell />;
}
