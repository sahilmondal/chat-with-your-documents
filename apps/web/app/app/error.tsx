"use client";

import { useEffect } from "react";
import { RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function WorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Workspace error:", error);
  }, [error]);

  return (
    <div className="flex h-svh flex-col items-center justify-center gap-4 bg-background px-6 text-center text-foreground">
      <div className="flex max-w-md flex-col gap-2">
        <h2 className="text-xl font-semibold tracking-tight">Unable to render workspace</h2>
        <p className="text-sm text-muted-foreground">
          Something unexpected occurred while loading your workspace.
        </p>
      </div>
      <Button onClick={reset} variant="outline">
        <RotateCcwIcon data-icon="inline-start" />
        Reload workspace
      </Button>
    </div>
  );
}
