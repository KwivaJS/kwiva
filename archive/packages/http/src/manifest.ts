// The route manifest IR. This is the second IR in the system (alongside the
// model IR) and the source for `@kwiva/client` types and future OpenAPI/MCP.
// See docs/framework/foundation/04-framework-http.md.

import type { StandardSchema } from "@kwiva/schema"

import type { RequestContext } from "./context.js"
import type { AfterHook, BeforeHook, Middleware } from "./lifecycle.js"
import type { WebSocketHandler } from "./ws.js"

/**
 * The HTTP methods supported by the route manifest.
 */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS"

/**
 * The validation schemas attached to a route.
 *
 * All schemas are Standard Schemas (valibot, zod, etc.). A route with no
 * schemas accepts anything.
 *
 * @see RouteOptions
 * @see RouteDefinition
 */
export interface RouteSchemas {
	/** Validates the parsed JSON request body. */
	body?: StandardSchema<unknown>
	/** Validates the parsed query string. */
	query?: StandardSchema<unknown>
	/** Validates the URL path parameters. */
	params?: StandardSchema<unknown>
	/** Validates the (lowercased) request headers. */
	headers?: StandardSchema<unknown>
	/** Validates the parsed request cookies. */
	cookies?: StandardSchema<unknown>
}

/**
 * A declarative response-cache rule (Nitro-grade `cache` route rule).
 *
 * @see RouteOptions.cache
 */
export interface CacheRule {
	/** Max age in seconds. Defaults to `1`. */
	maxAge?: number
	/** Serve stale while revalidating in the background. */
	swr?: boolean
	/** Additional seconds a stale value may be served. */
	staleMaxAge?: number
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
 * @see RouteOptions.cors
 */
export interface CorsRule {
	origin?: string | string[] | ((origin: string) => boolean)
	methods?: string[]
	allowedHeaders?: string[]
	exposedHeaders?: string[]
	credentials?: boolean
	maxAge?: number
}

/**
 * A declarative rate-limit rule (token bucket window).
 *
 * @see RouteOptions.rateLimit
 */
export interface RateLimitRule {
	/** Maximum requests per window. */
	max: number
	/** Window length in seconds. */
	per: number
	/** Optional stable key derivation (defaults to client IP or `ctx.state.userId`). */
	key?: (ctx: { headers: Record<string, string>; state: Record<string, unknown> }) => string
}

/**
 * Configuration for a single route declaration.
 *
 * Extends `RouteSchemas` with permission, documentation, and response
 * metadata. Handlers receive a `RequestContext` with `body`, `query`, and
 * `params` already validated against the supplied schemas.
 *
 * @see RouteHandler
 * @see RouteDefinition
 */
export interface RouteOptions {
	/** Validates the parsed JSON request body. */
	body?: StandardSchema<unknown>
	/** Validates the parsed query string. */
	query?: StandardSchema<unknown>
	/** Validates the URL path parameters. */
	params?: StandardSchema<unknown>
	/** Validates the (lowercased) request headers. */
	headers?: StandardSchema<unknown>
	/** Validates the parsed request cookies. */
	cookies?: StandardSchema<unknown>
	/** Permission namespace for route gating. `false` disables gating. */
	permission?: string | false
	/** OpenAPI tags assigned to this route. */
	tags?: string[]
	/** Short OpenAPI summary. */
	summary?: string
	/** Extended OpenAPI description. */
	description?: string
	/** Explicit success status (defaults: 201 for POST, 200 otherwise). */
	status?: number
	/** Route-level middleware references (names or objects). */
	middleware?: (string | Middleware)[]
	/** Route-level pre-handler hooks (guards). */
	beforeHandle?: BeforeHook | BeforeHook[]
	/** Route-level post-handler hooks. */
	afterHandle?: AfterHook | AfterHook[]
	/** Response schemas per status code (OpenAPI + validation metadata). */
	response?: Record<number, StandardSchema<unknown>>
	/** Stable OpenAPI operation id. */
	operationId?: string
	/** Mark the operation deprecated in OpenAPI. */
	deprecated?: boolean
	/** Media types this route can produce (drives `Accept` negotiation → 406). */
	produces?: string[]
	/** Declarative response caching. */
	cache?: CacheRule
	/** Declarative CORS handling. */
	cors?: CorsRule
	/** Declarative rate limiting. */
	rateLimit?: RateLimitRule
	/** Raw OpenAPI operation-object fields (escape hatch). */
	openAPI?: Record<string, unknown>
	/** Implicit model binding: the path param whose value loads the row. */
	bind?: { model: string; param?: string; key?: string } | false
	/** Arbitrary macro options (validated against `defineApp({ macros })`). */
	[macro: string]: unknown
}

/**
 * A route handler: receives the typed request context and returns a value,
 * an `ErrorResponse`, or a `Response`.
 *
 * @see RequestContext
 * @see RouteDefinition
 */
export type RouteHandler = (ctx: RequestContext) => unknown | Promise<unknown>

/**
 * A single, serializable route entry in the manifest.
 *
 * The manifest is the source for `@kwiva/client` types and future
 * OpenAPI/MCP generation.
 *
 * @see RouteManifest
 * @see RouteDefinition
 */
export interface RouteManifestEntry {
	/** The HTTP method. */
	method: HttpMethod
	/** The full path (including controller prefix). */
	path: string
	/** OpenAPI tags for this route. */
	tags: string[]
	/** Permission namespace for route gating, if set. */
	permission?: string | false
	/** Short OpenAPI summary, if set. */
	summary?: string
	/** Extended OpenAPI description, if set. */
	description?: string
	/** Set for IR-generated model routes: the source model name. */
	model?: string
	/** Set for IR-generated model routes: `list`/`get`/`create`/`update`/`delete`. */
	action?: string
	/** Explicit success status, when declared. */
	status?: number
	/**
	 * When true, the pipeline must NOT read the request body (leaves the stream
	 * intact for the handler — used by the mounted auth engine).
	 */
	rawBody?: boolean
	/** Validation schemas for body/query/params/headers/cookies. */
	schemas: RouteSchemas
	/** Route kind — `"ws"` for WebSocket upgrade routes. */
	kind?: "http" | "ws"
	/** Stable OpenAPI operation id, when declared. */
	operationId?: string
	/** Deprecation flag for OpenAPI. */
	deprecated?: boolean
	/** Media types this route can produce, when declared. */
	produces?: string[]
	/** Response schemas per status code, when declared. */
	response?: Record<number, StandardSchema<unknown>>
	/** Declarative cache rule, when declared. */
	cache?: CacheRule
	/** Declarative CORS rule, when declared. */
	cors?: CorsRule
	/** Declarative rate-limit rule, when declared. */
	rateLimit?: RateLimitRule
	/** Raw OpenAPI operation fields, when declared. */
	openAPI?: Record<string, unknown>
}

/**
 * A route entry paired with its executable handler.
 *
 * @see RouteManifestEntry
 * @see RouteHandler
 */
export interface RouteDefinition {
	/** The serializable route metadata. */
	entry: RouteManifestEntry
	/** The handler that produces the response. */
	handler: RouteHandler
	/** Route-level pre-handler hooks (guards, macros). */
	beforeHandle?: BeforeHook[]
	/** Route-level post-handler hooks (macros). */
	afterHandle?: AfterHook[]
	/** Route-level middleware references (names or objects). */
	middleware?: (string | Middleware)[]
	/** The raw declaration options, kept for app-level macro expansion. */
	options?: Record<string, unknown>
	/** The WebSocket handler for routes of kind `"ws"`. */
	ws?: WebSocketHandler
}

/**
 * The compiled route manifest for an application.
 *
 * @see RouteManifestEntry
 * @see buildManifest
 */
export interface RouteManifest {
	/** All registered routes. */
	routes: RouteManifestEntry[]
}

/**
 * Lift the body/query/params schemas out of `RouteOptions` into a
 * `RouteSchemas` object.
 *
 * Internal to `@kwiva/http`; set to constructive so the manifest entry only
 * stores the schemas actually supplied.
 *
 * @param options - Route options (or none, for a schema-less route).
 * @returns A `RouteSchemas` containing only the defined schemas.
 */
export function schemasFromOptions(options: RouteOptions = {}): RouteSchemas {
	const schemas: RouteSchemas = {}
	if (options.body !== undefined) schemas.body = options.body
	if (options.query !== undefined) schemas.query = options.query
	if (options.params !== undefined) schemas.params = options.params
	if (options.headers !== undefined) schemas.headers = options.headers
	if (options.cookies !== undefined) schemas.cookies = options.cookies
	return schemas
}

/**
 * Build a route manifest from route definitions.
 *
 * The manifest is the serializable snapshot of all routes — the source for
 * `@kwiva/client` types and future OpenAPI/MCP generation.
 *
 * @param definitions - The route definitions to include.
 * @returns A `RouteManifest` containing the entries.
 *
 * @see RouteManifest
 */
export function buildManifest(definitions: RouteDefinition[]): RouteManifest {
	return { routes: definitions.map((definition) => definition.entry) }
}
