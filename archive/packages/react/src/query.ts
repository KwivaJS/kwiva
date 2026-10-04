// Data-hook foundation — TanStack Query is the hidden client-cache engine
// (ADR-0016). App code uses these helpers/hooks, never `@tanstack/react-query`
// directly.
// See docs/framework/frontend/03-frontend-foundation.md and server/05-caching.md.

import { QueryClient, dehydrate, hydrate, type QueryClientConfig } from "@tanstack/react-query"

/**
 * The structural shape of one generated resource namespace on the typed client
 * (`@kwiva/client`). Keeping it structural lets hooks accept the fully-typed
 * `Client<...>` without importing it.
 */
export interface ResourceApi {
	list(query?: unknown): Promise<{ data?: unknown; error?: unknown }>
	get(id: unknown): Promise<{ data?: unknown; error?: unknown }>
	create(body: unknown): Promise<{ data?: unknown; error?: unknown }>
	update(id: unknown, body: unknown): Promise<{ data?: unknown; error?: unknown }>
	delete(id: unknown): Promise<{ data?: unknown; error?: unknown }>
}

/** A map of model name → generated resource namespace. */
export type DataClient = Record<string, ResourceApi>

/** The root prefix for every Kwiva query key. */
export const QUERY_KEY_ROOT = "kwiva"

/**
 * Create a `QueryClient` with Kwiva defaults (SSR-friendly staleTime, bounded
 * retries).
 *
 * @param options - Overrides merged over the defaults.
 * @returns A configured `QueryClient`.
 */
export function createQueryClient(options: QueryClientConfig = {}): QueryClient {
	return new QueryClient({
		defaultOptions: {
			queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
			mutations: { retry: 0 },
		},
		...options,
	})
}

/**
 * The query key for a model's list/resource query.
 *
 * @param model - The model name.
 * @param query - The list query (or undefined).
 */
export function resourceQueryKey(model: string, query?: unknown): readonly unknown[] {
	return [QUERY_KEY_ROOT, model, query ?? null]
}

/**
 * Query key for a single item.
 *
 * @param model - The model name.
 * @param id - The row id.
 */
export function itemQueryKey(model: string, id: unknown): readonly unknown[] {
	return [QUERY_KEY_ROOT, model, "item", id]
}

/**
 * Build the options for a model list query (usable with `prefetchQuery` on the
 * server and by `useList` on the client — same key ⇒ hydration is a cache
 * transfer, not a refetch).
 *
 * @param client - The typed API client.
 * @param model - The model name.
 * @param query - The list query.
 */
export function resourceQueryOptions(client: DataClient, model: string, query?: unknown) {
	return {
		queryKey: resourceQueryKey(model, query),
		queryFn: () => client[model]!.list(query),
	}
}

/**
 * Build the options for a single-item query.
 *
 * @param client - The typed API client.
 * @param model - The model name.
 * @param id - The row id.
 */
export function itemQueryOptions(client: DataClient, model: string, id: unknown) {
	return {
		queryKey: itemQueryKey(model, id),
		queryFn: () => client[model]!.get(id),
	}
}

/**
 * Serialize the query cache for SSR (embeds into the dehydrated state payload).
 *
 * @param client - The server-side `QueryClient`.
 */
export function dehydrateQueries(client: QueryClient): unknown {
	return dehydrate(client)
}

/**
 * Rehydrate the query cache on the client (cache transfer, not a refetch).
 *
 * @param client - The client-side `QueryClient`.
 * @param state - The dehydrated state from the server.
 */
export function hydrateQueries(client: QueryClient, state: unknown): void {
	hydrate(client, state as never)
}

/**
 * Build the options for an infinite (cursor/page) list query.
 *
 * @param client - The typed API client.
 * @param model - The model name.
 * @param query - The base list query.
 */
export function resourceInfiniteQueryOptions(client: DataClient, model: string, query?: unknown) {
	return {
		queryKey: resourceQueryKey(model, { ...(query as Record<string, unknown> | undefined), infinite: true }),
		initialPageParam: 1,
		queryFn: ({ pageParam }: { pageParam: number }) => client[model]!.list({ ...(query as Record<string, unknown> | undefined), page: pageParam }),
		getNextPageParam: (last: { data?: { page?: number; lastPage?: number } }) => {
			const page = last.data?.page ?? 1
			const lastPage = last.data?.lastPage ?? page
			return page < lastPage ? page + 1 : undefined
		},
	}
}
