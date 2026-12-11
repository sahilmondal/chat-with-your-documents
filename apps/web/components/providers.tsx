"use client";

import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { onAuthTokenCaptured, setApiBaseUrl, setAuthToken } from "@repo/ui-clients";
import { Toaster } from "@/components/ui/toast";
import { useAuthStore } from "@/stores/use-auth-store";

if (typeof window !== "undefined") {
  setApiBaseUrl(process.env.NEXT_PUBLIC_API_URL ?? "");
}

function ApiBootstrap() {
  useEffect(() => {
    setApiBaseUrl(process.env.NEXT_PUBLIC_API_URL ?? "");
    setAuthToken(useAuthStore.getState().token);
    onAuthTokenCaptured((token) => useAuthStore.getState().setToken(token));
    const unsubscribe = useAuthStore.subscribe((state) => setAuthToken(state.token));
    return () => {
      unsubscribe();
      onAuthTokenCaptured(null);
    };
  }, []);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <ApiBootstrap />
      <Toaster>{children}</Toaster>
    </QueryClientProvider>
  );
}
