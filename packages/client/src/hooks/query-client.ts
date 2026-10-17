// Query client — TanStack Query singleton + SSR de/rehydration (M4, 4.4).
//
// Browser: one shared `QueryClient` (module singleton). Server: a fresh
// client per render (no cross-request cache leakage) — the renderer creates
// one per page render and dehydrates it into the hydration seed.
// `ClientProvider` binds either (plus `HydrationBoundary`) for the tree.

import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
  type DehydratedState,
} from "@tanstack/react-query";
import { createElement, type ReactElement, type ReactNode } from "react";

/** Fresh client (server renders + tests; never shared across requests). */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Kwiva semantics: stale-while-revalidate, single retry.
        staleTime: 0,
        gcTime: 5 * 60 * 1_000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  });
}

let browserClient: QueryClient | undefined;

/** Browser singleton (created on first use). */
export function getQueryClient(): QueryClient {
  if (typeof window === "undefined") {
    // No ambient singleton on the server — callers pass an explicit client.
    return createQueryClient();
  }
  if (browserClient === undefined) browserClient = createQueryClient();
  return browserClient;
}

/** Reset the browser singleton (tests). */
export function resetQueryClient(): void {
  browserClient = undefined;
}

/** Dehydrate a client into the hydration seed (renderer embeds it). */
export function dehydrateClient(client: QueryClient): DehydratedState {
  return dehydrate(client);
}

/**
 * Bind a query client to the tree (browser singleton by default; pass the
 * server-created client + seed during hydration).
 */
export function ClientProvider({
  children,
  client,
  dehydratedState,
}: {
  children: ReactNode;
  client?: QueryClient;
  dehydratedState?: DehydratedState | null;
}): ReactElement {
  const resolved = client ?? getQueryClient();
  return createElement(
    QueryClientProvider,
    { client: resolved },
    createElement(HydrationBoundary, { state: dehydratedState }, children)
  );
}
