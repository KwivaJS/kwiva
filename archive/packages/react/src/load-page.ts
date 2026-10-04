// Page loading — validate search, run beforeLoad, run the loader, build head.
// React-free so it runs identically on the server and during preloading.
// See docs/framework/frontend/01-routing.md and frontend/02-ssr.md.

import { parseSearch, runBeforeLoad, validateSearch, type RouterContext, type RouterLocation } from "@kwiva/router"

import type { HeadConfig, PageDefinition } from "./define-page.js"

/**
 * Inputs for loading a page.
 *
 * @see loadPage
 */
export interface LoadPageInput {
	/** Captured path params. */
	params?: Record<string, string>
	/** Raw search string (with or without `?`). */
	search?: string
	/** Matched pathname. */
	pathname?: string
	/** Full location (defaults to pathname + search). */
	location?: RouterLocation
	/** Resolved session. */
	session?: unknown
	/** The typed API client. */
	client?: unknown
	/** Navigation abort signal. */
	signal?: AbortSignal
	/** Additional context values. */
	[key: string]: unknown
}

/**
 * The result of loading a page.
 *
 * @see loadPage
 */
export interface LoadPageResult<TSearch, TLoaderData> {
	/** Validated search params. */
	search: TSearch
	/** Loader data (may contain deferred values). */
	loaderData: TLoaderData
	/** Head/meta, when the page declares it. */
	head?: HeadConfig
	/** The router context built for this load. */
	context: RouterContext
}

/**
 * Load a page: validate search → beforeLoad → loader → head.
 *
 * `beforeLoad` and the loader may throw `redirect()` / `notFound()` signals;
 * those propagate to the caller (the SSR handler or the client router).
 *
 * @param page - The page definition.
 * @param input - Params/search/session/client/context.
 * @returns The validated search, loader data, head, and context.
 */
export async function loadPage<
	TSearch = unknown,
	TLoaderData = unknown,
	TParams extends Record<string, string> = Record<string, string>,
>(
	page: PageDefinition<TSearch, TLoaderData, TParams>,
	input: LoadPageInput = {},
): Promise<LoadPageResult<TSearch, TLoaderData>> {
	const params = input.params ?? {}
	const pathname = input.pathname ?? "/"
	const parsed = parseSearch(input.search ?? "")
	const search = (page.validateSearch !== undefined ? validateSearch(page.validateSearch, parsed) : parsed) as TSearch
	const location = input.location ?? { pathname, search: input.search ?? "", hash: "" }

	const { params: _p, search: _s, pathname: _path, location: _loc, session: _sess, client: _c, signal: _sig, ...extras } = input
	void _p
	void _s
	void _path
	void _loc
	void _sess
	void _c
	void _sig

	const context: RouterContext = {
		...extras,
		pathname,
		params,
		search,
		location,
	}
	if (input.session !== undefined) context.session = input.session
	if (input.client !== undefined) context.client = input.client
	if (input.signal !== undefined) context.signal = input.signal

	if (page.beforeLoad !== undefined) await runBeforeLoad([page.beforeLoad], context)
	const loaderData = (page.loader !== undefined ? await page.loader(context) : undefined) as TLoaderData

	const result: LoadPageResult<TSearch, TLoaderData> = { search, loaderData, context }
	if (page.head !== undefined) {
		result.head = await page.head({ loaderData, search, params: params as TParams })
	}
	return result
}
