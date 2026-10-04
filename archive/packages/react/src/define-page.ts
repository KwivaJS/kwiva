// `definePage` — the page factory (ADR-0019). This module is deliberately
// runtime-light and React-free: it defines and loads a page's data; the React
// bindings (Link/Outlet/hooks) and the SSR renderer consume it.
// See docs/framework/frontend/01-routing.md.

import type { RouterContext } from "@kwiva/router"
import type { StandardSchema } from "@kwiva/schema"

/**
 * Head/meta configuration returned by a page's `head` callback.
 *
 * @see PageDefinition.head
 */
export interface HeadConfig {
	/** Document title. */
	title?: string
	/** `<meta>` tags. */
	meta?: Array<{ name?: string; property?: string; content?: string }>
	/** `<link>` tags. */
	links?: Array<Record<string, string>>
}

/**
 * Per-page caching / rendering rules (Nitro-grade route rules).
 *
 * @see PageDefinition.rules
 */
export interface PageRules {
	/** Full-response cache TTL in seconds. */
	cache?: number
	/** Stale-while-revalidate TTL in seconds. */
	swr?: number
	/** Incremental static regeneration interval in seconds. */
	isr?: number
	/** Build the page once (prerender). */
	static?: boolean
	/** Prerender at build time. */
	prerender?: boolean
}

/**
 * The context passed to `loaderDeps` (search + params only, for refetch keys).
 *
 * @see PageDefinition.loaderDeps
 */
export interface LoaderDepsContext<TSearch, TParams extends Record<string, string>> {
	search: TSearch
	params: TParams
}

/**
 * A page definition — the object returned by `definePage`.
 *
 * @typeParam TSearch - Validated search type.
 * @typeParam TLoaderData - Loader return type.
 * @typeParam TParams - Path param names.
 *
 * @see definePage
 */
export interface PageDefinition<
	TSearch = unknown,
	TLoaderData = unknown,
	TParams extends Record<string, string> = Record<string, string>,
> {
	/** Validates + types the URL search params. */
	validateSearch?: StandardSchema<TSearch>
	/** Guard that runs before loaders (may redirect / notFound). */
	beforeLoad?: (ctx: RouterContext) => void | Promise<void>
	/** Data loader (may return deferred values via `stream`). */
	loader?: (ctx: RouterContext) => TLoaderData | Promise<TLoaderData>
	/** Derives the refetch key from search/params. */
	loaderDeps?: (ctx: LoaderDepsContext<TSearch, TParams>) => unknown
	/** Component shown while loading. */
	pendingComponent?: unknown
	/** Delay before showing the pending component (ms). */
	pendingMs?: number
	/** Minimum time the pending component stays visible (ms). */
	pendingMinMs?: number
	/** Component shown on error. */
	errorComponent?: unknown
	/** Component shown when the route matches nothing. */
	notFoundComponent?: unknown
	/** Serialized head/meta factory. */
	head?: (ctx: { loaderData: TLoaderData; search: TSearch; params: TParams }) => HeadConfig | Promise<HeadConfig>
	/** The page component. */
	component?: unknown
	/** Caching / rendering rules. */
	rules?: PageRules
}

/**
 * Define a page. Identity at runtime; carries `params`/`search`/`loaderData`
 * inference through the type system.
 *
 * @param config - The page definition.
 * @returns The same definition, typed.
 *
 * @example
 * ```ts
 * export default definePage({
 *   validateSearch: (s) => s.object({ q: s.optional(s.string()) }),
 *   loader: async ({ params, client }) => ({ post: await client.posts.get(params.id) }),
 *   head: ({ loaderData }) => ({ title: loaderData.post.title }),
 *   component: PostPage,
 * })
 * ```
 */
export function definePage<
	TSearch = unknown,
	TLoaderData = unknown,
	TParams extends Record<string, string> = Record<string, string>,
>(config: PageDefinition<TSearch, TLoaderData, TParams>): PageDefinition<TSearch, TLoaderData, TParams> {
	return config
}
