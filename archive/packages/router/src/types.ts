// Core router types shared by matching, history, loaders, and the React
// bindings. See docs/framework/frontend/01-routing.md.

/**
 * A route record in the compiled route tree.
 *
 * `path` is a full path pattern (`/posts/$id`); nested records concatenate
 * their parent's path during flattening.
 *
 * @see RouteMatch
 */
export interface RouteRecord {
	/** Stable route id (the source file id, e.g. `posts.$id`). */
	id: string
	/** The path pattern (`/posts/$id`, `/files/$`, `/`). */
	path: string
	/** Child routes (nested layouts). */
	children?: RouteRecord[]
	/** Arbitrary route metadata attached by the page. */
	meta?: Record<string, unknown>
}

/**
 * A successful route match.
 *
 * @see matchRoutes
 */
export interface RouteMatch {
	/** The matched route record. */
	route: RouteRecord
	/** Captured `$param` values. */
	params: Record<string, string>
	/** The catch-all `$` value, when the pattern ends in a splat. */
	splat?: string
	/** Match specificity score (higher = better). */
	score: number
}

/**
 * A parsed URL location.
 *
 * @see RouterHistory
 */
export interface RouterLocation {
	/** The path portion (e.g. `/posts/42`). */
	pathname: string
	/** The raw query string, including the leading `?` when present. */
	search: string
	/** The fragment, including the leading `#` when present. */
	hash: string
}

/**
 * A navigation history implementation (memory/browser/hash).
 *
 * @see createMemoryHistory
 */
export interface RouterHistory {
	/** The current location. */
	readonly location: RouterLocation
	/** Subscribe to location changes; returns an unsubscribe function. */
	listen(listener: (location: RouterLocation) => void): () => void
	/** Navigate, pushing a new entry. */
	push(to: string): void
	/** Navigate, replacing the current entry. */
	replace(to: string): void
	/** Go back one entry. */
	back(): void
}
