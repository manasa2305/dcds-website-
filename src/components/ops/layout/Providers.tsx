"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { ToastProvider } from "../ui/Toast";
import { OfflineNotice } from "./OfflineNotice";

/** Asking again only helps when the trouble may pass. */
const mayPass = (error: Error) => !(error instanceof ApiError) || error.code === "NETWORK" || error.code === "SERVER";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: (count, error) => count < 2 && mayPass(error) },
    // Without this a change made offline waits, and is sent by itself once the internet is back, perhaps after the person has moved on.
    mutations: { networkMode: "always" },
  } }));
  return (
    <QueryClientProvider client={client}>
      <OfflineNotice />
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}
