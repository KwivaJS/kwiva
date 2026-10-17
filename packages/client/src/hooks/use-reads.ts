// Data hooks — reads (M4, batch 4.4).
//
// Thin TanStack Query bindings over the typed client: each hook's `queryFn`
// is the Eden-backed route call, keys derive from route id + arguments
// (identical calls share one entry). Full option passthrough (`staleTime`,
// `gcTime`, `enabled`, … — re-exported as `QueryOptions`).

import {
  useQuery,
  type UseQueryOptions,
  type UseQueryResult,
} from "@tanstack/react-query";

import { callRoute } from "../client";

/** Route call args (`{ params?; query?; body? }`). */
export type RouteArgs = Record<string, unknown>;

/** Split `PostsController.get` → `["PostsController", "get"]`. */
export function splitRouteId(routeId: string): [string, string] {
  const dot = routeId.lastIndexOf(".");
  if (dot === -1) return [routeId, ""];
  return [routeId.slice(0, dot), routeId.slice(dot + 1)];
}

/**
 * Query key for a route call: `["kwiva", controller, method, args?]`.
 * Segmented (not dotted) so family invalidation (`["kwiva", controller]`)
 * prefix-matches every method — TanStack matches per segment.
 */
export function routeKey(
  routeId: string,
  args?: RouteArgs
): ReadonlyArray<unknown> {
  const [controller, method] = splitRouteId(routeId);
  return args === undefined
    ? ["kwiva", controller, method]
    : ["kwiva", controller, method, args];
}

/** Options passthrough (everything except key/fn, which Kwiva owns). */
export type QueryHookOptions<TData> = Omit<
  UseQueryOptions<TData, unknown, TData, ReadonlyArray<unknown>>,
  "queryKey" | "queryFn"
>;

/**
 * One entity by id: `useResource("PostsController.get", { params: { id } })`.
 * Refetches when arguments change; participates in the shared cache.
 */
export function useResource<TData = unknown>(
  routeId: string,
  args?: RouteArgs,
  options: QueryHookOptions<TData> = {}
): UseQueryResult<TData, unknown> {
  return useQuery<TData, unknown, TData, ReadonlyArray<unknown>>({
    ...options,
    queryKey: routeKey(routeId, args),
    queryFn: async () => (await callRoute(routeId, args)) as TData,
  });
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
  return useQuery<TData, unknown, TData, ReadonlyArray<unknown>>({
    ...options,
    queryKey: routeKey(routeId, args),
    queryFn: async () => (await callRoute(routeId, args)) as TData,
  });
}
