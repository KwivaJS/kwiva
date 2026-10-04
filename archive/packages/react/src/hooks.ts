// React data hooks over the hidden TanStack Query engine. The React-free core
// (definePage/loadPage/renderPage) stays engine-neutral; these hooks are the
// client-cache surface.
//
// Written with `createElement` (no JSX) so the package stays framework-thin and
// needs no JSX build config.
// See docs/framework/frontend/03-frontend-foundation.md.

import { createElement, type ReactNode } from "react"
import {
	QueryClientProvider,
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
	type QueryClient,
} from "@tanstack/react-query"

import {
	QUERY_KEY_ROOT,
	itemQueryOptions,
	resourceInfiniteQueryOptions,
	resourceQueryOptions,
	type DataClient,
} from "./query.js"

/**
 * Provide the TanStack Query cache to the React tree.
 *
 * @param props - The query client + children.
 */
export function QueryProvider(props: { client: QueryClient; children?: ReactNode }): ReactNode {
	return createElement(QueryClientProvider, { client: props.client }, props.children)
}

/** Read a model list (paginated envelope). */
export function useList(client: DataClient, model: string, query?: unknown) {
	return useQuery(resourceQueryOptions(client, model, query))
}

/** Read a single model row by id. */
export function useResource(client: DataClient, model: string, id: unknown) {
	return useQuery(itemQueryOptions(client, model, id))
}

/** Paginate a model list (page-based infinite query). */
export function useInfiniteList(client: DataClient, model: string, query?: unknown) {
	return useInfiniteQuery(resourceInfiniteQueryOptions(client, model, query) as never)
}

/** Create a row and invalidate the model cache. */
export function useCreate(client: DataClient, model: string) {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: (body: unknown) => client[model]!.create(body),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: [QUERY_KEY_ROOT, model] }),
	})
}

/** Update a row and invalidate the model cache. */
export function useUpdate(client: DataClient, model: string) {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: (input: { id: unknown; body: unknown }) => client[model]!.update(input.id, input.body),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: [QUERY_KEY_ROOT, model] }),
	})
}

/** Delete a row and invalidate the model cache. */
export function useDelete(client: DataClient, model: string) {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: (id: unknown) => client[model]!.delete(id),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: [QUERY_KEY_ROOT, model] }),
	})
}

/** Return a function that invalidates a model's (or all) cached queries. */
export function useInvalidate(model?: string): (target?: string) => Promise<void> {
	const queryClient = useQueryClient()
	return async (target?: string) => {
		const scope = target ?? model
		await queryClient.invalidateQueries({ queryKey: scope === undefined ? [QUERY_KEY_ROOT] : [QUERY_KEY_ROOT, scope] })
	}
}

/** Access the underlying `QueryClient` (e.g. for `prefetchQuery` on the server). */
export function useQueryCache(): QueryClient {
	return useQueryClient()
}
