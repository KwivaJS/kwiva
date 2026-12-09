// Data hooks — reads (M4, batch 4.4).
//
// Thin TanStack Query bindings over the typed client: each hook's `queryFn`
// is the Eden-backed route call, keys derive from route id + arguments
// (identical calls share one entry). Full option passthrough (`staleTime`,
// `gcTime`, `enabled`, … — re-exported as `QueryOptions`).

import {
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryOptions,
  type UseQueryResult,
} from "@tanstack/react-query";

import { routeKey } from "../route-codec";
import { callRoute } from "../client";
import type { CallOptions } from "../route-types";
import {
  getQueryClient,
  isSsrQueryClient,
  ssrQueryHeaders,
} from "./query-client";

// Re-exports keep the existing module paths (and public barrel) unchanged.
export { canonicalArgs, routeKey, splitRouteId } from "../route-codec";

/** Route call args (`{ params?; query?; body? }`). */
export type RouteArgs = Record<string, unknown>;

/** Options passthrough (everything except key/fn, which Kwiva owns). */
export type QueryHookOptions<TData> = Omit<
  UseQueryOptions<TData, unknown, TData, ReadonlyArray<unknown>>,
  "queryKey" | "queryFn"
>;

/**
 * Whether an SSR discovery render should start this query's fetch.
 *
 * Non-Suspense queries do not fetch during `renderToString` (observers mount
 * in effects, which never run on the server), so discovery starts the fetch
 * explicitly: only for clients created by the SSR adapter, once per cache
 * entry, never in the browser.
 */
export function shouldStartServerPrefetch(
  client: QueryClient,
  queryKey: ReadonlyArray<unknown>,
  enabled: unknown
): boolean {
  if (!isSsrQueryClient(client) || enabled === false) return false;
  const existing = client.getQueryCache().find({ queryKey, exact: true });
  return (
    existing === undefined ||
    (existing.state.data === undefined && existing.state.fetchStatus === "idle")
  );
}

/** Call options for a query: SSR forwards the incoming request headers. */
export function callOptionsFor(client: QueryClient): CallOptions {
  const headers = ssrQueryHeaders(client);
  return headers === undefined ? {} : { headers };
}

/** Shared implementation behind `useResource` and `useList`. */
function useRouteQuery<TData = unknown>(
  routeId: string,
  args?: RouteArgs,
  options: QueryHookOptions<TData> = {}
): UseQueryResult<TData, unknown> {
  const queryClient = useQueryClient();
  const queryKey = routeKey(routeId, args);
  const callOptions = callOptionsFor(queryClient);
  const queryFn = async () =>
    (await callRoute(routeId, args, callOptions)) as TData;
  if (shouldStartServerPrefetch(queryClient, queryKey, options.enabled)) {
    void queryClient
      .prefetchQuery({ queryKey, queryFn })
      .catch(() => undefined);
  }
  return useQuery<TData, unknown, TData, ReadonlyArray<unknown>>({
    ...options,
    queryKey,
    queryFn,
  });
}

/**
 * One entity by id: `useResource("PostsController.get", { params: { id } })`.
 * Refetches when arguments change; participates in the shared cache.
 */
export function useResource<TData = unknown>(
  routeId: string,
  args?: RouteArgs,
  options: QueryHookOptions<TData> = {}
): UseQueryResult<TData, unknown> {
  return useRouteQuery(routeId, args, options);
}

/**
 * A page of entities: `useList("PostsController.list", { query: { page } })`.
 * Identical calls share one cache entry; `refetch()` forces a fresh read.
 */
export function useList<TData = unknown>(
  routeId: string,
  args?: RouteArgs,
  options: QueryHookOptions<TData> = {}
): UseQueryResult<TData, unknown> {
  return useRouteQuery(routeId, args, options);
}

export interface PrefetchOptions {
  /** Stale time for the seeded entry (default: query default). */
  readonly staleTime?: number;
  /** Target client (default: the browser singleton). */
  readonly client?: QueryClient;
}

/**
 * Warm one route call in the shared cache (link hover/focus, route
 * transitions). No-op when the entry is already fresh.
 */
export async function prefetchRoute<TData = unknown>(
  routeId: string,
  args?: RouteArgs,
  options: PrefetchOptions = {}
): Promise<void> {
  const client = options.client ?? getQueryClient();
  await client.prefetchQuery({
    queryKey: routeKey(routeId, args),
    queryFn: async () => (await callRoute(routeId, args)) as TData,
    ...(options.staleTime !== undefined
      ? { staleTime: options.staleTime }
      : {}),
  });
}
