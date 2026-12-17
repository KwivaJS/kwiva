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
 * Await every currently in-flight query without rejecting on query failures.
 * Returns whether any fetch was awaited (SSR discovery uses this to decide
 * whether another render pass may start dependent queries). The loop is
 * bounded so polling intervals cannot keep a server render alive forever.
 */
export async function flushQueryClient(client: QueryClient): Promise<boolean> {
  let awaited = false;
  for (let round = 0; round < 10; round += 1) {
    const pending = client
      .getQueryCache()
      .getAll()
      .map((query) => query.promise)
      .filter((promise): promise is Promise<unknown> => promise !== undefined);
    if (pending.length === 0) return awaited;
    awaited = true;
    await Promise.allSettled(pending);
  }
  return awaited;
}

/** Clear one query cache in memory (logout / identity or tenant switches). */
export async function clearQueryCache(client?: QueryClient): Promise<void> {
  if (client === undefined && typeof window === "undefined") return;
  (client ?? getQueryClient()).clear();
}

/** Per-render context for SSR query calls (incoming request headers). */
export interface SsrQueryContext {
  readonly headers?: Record<string, string>;
}

// Hop-by-hop / request-framing headers that must not follow an in-process
// call: the transport builds the request line and body itself.
const OMITTED_HEADERS = new Set([
  "connection",
  "content-length",
  "expect",
  "host",
  "transfer-encoding",
  "upgrade",
]);

function forwardableHeaders(
  headers: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (!OMITTED_HEADERS.has(name.toLowerCase())) out[name] = value;
  }
  return out;
}

/** Renderer adapter for automatic SSR query-cache hydration. */
export interface SsrQueryRendering {
  /** One isolated client; the context carries the incoming request headers. */
  createClient(context?: SsrQueryContext): QueryClient;
  flush(client: unknown): Promise<boolean>;
  dehydrate(client: unknown): unknown;
}

// Discovery-render clients are marked here so the data hooks can start their
// fetches during SSR without doing so in the browser (or in a test that
// installs a DOM). A client created by `createQueryRendering` is the signal.
const ssrClients = new WeakSet<QueryClient>();
const ssrContexts = new WeakMap<QueryClient, SsrQueryContext>();

/** True when `client` belongs to an SSR discovery render. */
export function isSsrQueryClient(client: QueryClient): boolean {
  return ssrClients.has(client);
}

/** Headers forwarded to a server query call (empty in the browser). */
export function ssrQueryHeaders(
  client: QueryClient
): Record<string, string> | undefined {
  return ssrContexts.get(client)?.headers;
}

/**
 * The `QueryRendering` adapter `@kwivajs/ui` consumes. Creating the adapter is
 * the only place the renderer seam touches TanStack Query.
 */
export function createQueryRendering(): SsrQueryRendering {
  return {
    createClient: (context) => {
      const client = createQueryClient();
      ssrClients.add(client);
      if (context?.headers !== undefined) {
        ssrContexts.set(client, {
          headers: forwardableHeaders(context.headers),
        });
      }
      return client;
    },
    flush: (client: unknown) => flushQueryClient(client as QueryClient),
    dehydrate: (client: unknown) => dehydrateClient(client as QueryClient),
  };
}

/** Props accepted by {@link ClientProvider}. */
export interface ClientProviderProps {
  children: ReactNode;
  client?: QueryClient;
  dehydratedState?: DehydratedState | null;
}

/**
 * Bind a query client to the tree (browser singleton by default; pass the
 * server-created client + seed during hydration).
 */
export function ClientProvider({
  children,
  client,
  dehydratedState,
}: ClientProviderProps): ReactElement {
  const resolved = client ?? getQueryClient();
  return createElement(
    QueryClientProvider,
    { client: resolved },
    createElement(HydrationBoundary, { state: dehydratedState }, children)
  );
}
