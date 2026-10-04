/**
 * @module router
 *
 * The owned router core — `@kwiva/router`.
 *
 * Responsibilities:
 * - Route-tree types + score-based matching (`$param`, `:param`, splats)
 * - History adapters (memory/browser)
 * - Typed, validated search params
 * - Loaders, deferred data (`stream`), beforeLoad guards, redirect/notFound
 *
 * File-based scanning/codegen lands on top of this core. See
 * docs/framework/frontend/01-routing.md.
 */

export type { RouteRecord, RouteMatch, RouterLocation, RouterHistory } from "./types.js"

export { matchPath, matchRoutes, flattenRoutes } from "./match.js"

export { parseLocation, createMemoryHistory, createBrowserHistory } from "./history.js"

export { fileToRoute, scanPageFiles, scanPages } from "./scanner.js"

export { generateRouteTreeTypes, generateRouteTreeModule, paramsOf } from "./codegen.js"

export { parseSearch, validateSearch, SearchValidationError } from "./search.js"

export {
	stream,
	isDeferred,
	resolveData,
	redirect,
	RedirectSignal,
	notFound,
	NotFoundSignal,
	runBeforeLoad,
	runLoaders,
	type RouterContext,
	type BeforeLoadHook,
	type LoaderFn,
	type Deferred,
	type RedirectOptions,
} from "./loaders.js"

import { matchRoutes } from "./match.js"
import { parseSearch, validateSearch } from "./search.js"
import type { RouterLocation, RouteMatch, RouteRecord } from "./types.js"
import type { StandardSchema } from "@kwiva/schema"

/** A compiled router over a set of route records. */
export interface Router {
	/** Match a pathname against the route tree (best match first). */
	match(pathname: string): RouteMatch[]
	/** Resolve params + validated search for a pathname/search pair. */
	resolve(pathname: string, search: string, validate?: StandardSchema<unknown>): {
		matches: RouteMatch[]
		params: Record<string, string>
		search: Record<string, string | string[]>
	}
}

/**
 * Compile a route tree into a `Router`.
 *
 * @param records - The route records.
 * @returns A `Router`.
 */
export function createRouter(records: readonly RouteRecord[]): Router {
	return {
		match: (pathname) => matchRoutes(records, pathname),
		resolve(pathname, search, validate) {
			const matches = matchRoutes(records, pathname)
			const parsed = parseSearch(search)
			const validated = validate === undefined ? parsed : (validateSearch(validate, parsed) as Record<string, string | string[]>)
			return { matches, params: matches[0]?.params ?? {}, search: validated }
		},
	}
}

/** Build a `RouterLocation` literal (convenience). */
export function location(pathname: string, search = "", hash = ""): RouterLocation {
	return { pathname, search, hash }
}
