// Cross-cutting HTTP route-rule descriptors.
//
// Route rules are the engine-level (`Nitro routeRules`) caching / redirect /
// proxy / header behavior keyed by URL pattern. They live in `@kwiva/core` so
// that `@kwiva/config` (the `kwiva.config.ts > routes` entry), `@kwiva/http`
// (the engine mapping), and `@kwiva/data` (inline model route options) can all
// reference one shape without introducing package cycles (ADR-0017).
//
// Engine-only rules (`isr`, `swr`, `static`, `prerender`, `redirect`, `proxy`,
// `headers`) are declared centrally in `kwiva.config.ts > routes` because Nitro
// needs them at build time. The `cache` / `cors` / `rateLimit` rules may also
// be set inline on `defineController` / `defineModel`, where the owned HTTP
// pipeline applies them per request. See application/03-configuration.md.

/**
 * A declarative response-cache rule (Nitro-grade `cache` route rule).
 *
 * @see RouteRules.cache
 */
export interface CacheRouteRule {
	/** Max age in seconds. Defaults to `1`. */
	maxAge?: number
	/** Serve stale while revalidating in the background. */
	swr?: boolean
	/** Additional seconds a stale value may be served. */
	staleMaxAge?: number
	/** Cache tags for targeted invalidation. */
	tags?: string[]
	/** Request headers that participate in the cache key. */
	varies?: string[]
	/** Query parameters that participate in the cache key (empty = none). */
	allowQuery?: boolean | string[]
	/** Cookies that participate in the cache key. */
	allowCookies?: string[]
	/** Advertise `cache-control` to clients (default `true`). */
	sendCacheControl?: boolean
	/** Add an `X-Cache` status header (default `true`). */
	cacheStatusHeader?: boolean | string
}

/**
 * A declarative CORS rule.
 *
 * @see RouteRules.cors
 */
export interface CorsRouteRule {
	origin?: string | string[] | ((origin: string) => boolean)
	methods?: string[]
	allowedHeaders?: string[]
	exposedHeaders?: string[]
	credentials?: boolean
	maxAge?: number
}

/**
 * A declarative rate-limit rule (fixed window).
 *
 * @see RouteRules.rateLimit
 */
export interface RateLimitRouteRule {
	/** Maximum requests per window. */
	max: number
	/** Window length in seconds. */
	per: number
}

/**
 * Engine-grade route rules for a URL pattern (Nitro `routeRules` parity).
 *
 * Declared centrally in `kwiva.config.ts > routes`; the `cache`, `cors`, and
 * `rateLimit` keys may additionally be overridden inline on
 * `defineController` / `defineModel` (ADR-0020).
 *
 * @see RouteRulesMap
 * @see https://nitro.build/config#routerules
 */
export interface RouteRules {
	/** Cache the response (boolean or a detailed rule). */
	cache?: boolean | CacheRouteRule
	/** Stale-while-revalidate window (seconds). */
	swr?: number | boolean
	/** Incremental static regeneration window (seconds). */
	isr?: number | boolean
	/** Serve a single static asset. */
	static?: boolean
	/** Prerender at build time. */
	prerender?: boolean
	/** Redirect to another location. */
	redirect?: string | { to: string; status?: number }
	/** Proxy to an upstream URL. */
	proxy?: string
	/** Extra response headers. */
	headers?: Record<string, string>
	/** CORS policy. */
	cors?: boolean | CorsRouteRule
	/** Rate limit (requests per window). */
	rateLimit?: RateLimitRouteRule
	/** Any additional Nitro route-rule key. */
	[key: string]: unknown
}

/**
 * A map of URL patterns to their route rules.
 *
 * This is the shape of `kwiva.config.ts > routes`.
 *
 * @see RouteRules
 */
export type RouteRulesMap = Record<string, RouteRules>
