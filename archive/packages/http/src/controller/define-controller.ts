// `defineController` — the route-registration factory. Supports REST handlers,
// nestable `guard()` scopes, route-level lifecycle hooks, and arbitrary macro
// options (expanded by `compose`/`defineApp`). Guards, macros and websockets
// follow docs/framework/foundation/04-framework-http.md.

import type { AfterHook, BeforeHook, Middleware } from "../lifecycle.js"
import { toArray } from "../lifecycle.js"
import { error } from "../error.js"
import { models } from "@kwiva/data"
import type {
	CacheRule,
	CorsRule,
	HttpMethod,
	RateLimitRule,
	RouteDefinition,
	RouteHandler,
	RouteManifestEntry,
	RouteOptions,
	RouteSchemas,
} from "../manifest.js"
import { schemasFromOptions } from "../manifest.js"
import type { WebSocketHandler } from "../ws.js"

/**
 * Options accepted by `guard()` — applied to every route declared inside the
 * guard scope. Guards nest; inner scopes accumulate onto outer ones.
 *
 * @see ControllerBuilder.guard
 */
export interface GuardOptions {
	/** Middleware references (names or objects) applied to scoped routes. */
	middleware?: (string | Middleware)[]
	/** Pre-handler hooks (guards) applied to scoped routes. */
	beforeHandle?: BeforeHook | BeforeHook[]
	/** Post-handler hooks applied to scoped routes. */
	afterHandle?: AfterHook | AfterHook[]
	/** Default schemas for scoped routes (route-level schemas win). */
	schemas?: RouteSchemas
}

/**
 * The route-registration surface handed to `defineController`'s setup
 * callback.
 *
 * Each method registers a route on the controller, returning the produced
 * `RouteDefinition` (handy for arranging routes explicitly).
 *
 * @see defineController
 * @see RouteOptions
 * @see RouteDefinition
 */
export interface ControllerBuilder {
	/** Register a GET route. */
	get(path: string, handler: RouteHandler, options?: RouteOptions): RouteDefinition
	/** Register a POST route. */
	post(path: string, handler: RouteHandler, options?: RouteOptions): RouteDefinition
	/** Register a PUT route. */
	put(path: string, handler: RouteHandler, options?: RouteOptions): RouteDefinition
	/** Register a PATCH route. */
	patch(path: string, handler: RouteHandler, options?: RouteOptions): RouteDefinition
	/** Register a DELETE route. */
	delete(path: string, handler: RouteHandler, options?: RouteOptions): RouteDefinition
	/** Register a HEAD route. */
	head(path: string, handler: RouteHandler, options?: RouteOptions): RouteDefinition
	/** Register an OPTIONS route. */
	options(path: string, handler: RouteHandler, options?: RouteOptions): RouteDefinition
	/** Register a route for every common method (GET/POST/PUT/PATCH/DELETE). */
	all(path: string, handler: RouteHandler, options?: RouteOptions): RouteDefinition[]
	/** Register a route for an explicit method. */
	method(verb: HttpMethod, path: string, handler: RouteHandler, options?: RouteOptions): RouteDefinition
	/**
	 * Register a WebSocket route (`kind: "ws"`).
	 *
	 * The returned definition participates in the manifest; the runtime
	 * adapter binds the handler via the app's `WebSocketRegistry`.
	 */
	ws(path: string, handler: WebSocketHandler, options?: RouteOptions): RouteDefinition
	/**
	 * Open a nestable guard scope. The setup callback receives a builder whose
	 * routes inherit the guard's middleware/hooks/schemas.
	 */
	guard<T>(options: GuardOptions, setup: (g: ControllerBuilder) => T): T
}

/**
 * Configuration for `defineController`.
 *
 * @see defineController
 * @see Controller
 */
export interface ControllerOptions {
	/** URL prefix for all routes. Defaults to the controller name. */
	prefix?: string
	/** OpenAPI tags applied to the controller's routes. */
	tags?: string[]
	/** Permission namespace applied to routes that do not set one. `false`
	 * disables gating. */
	permission?: string | false
	/** Controller-wide middleware references. */
	middleware?: (string | Middleware)[]
	/** Controller-wide pre-handler hooks. */
	beforeHandle?: BeforeHook | BeforeHook[]
	/** Controller-wide post-handler hooks. */
	afterHandle?: AfterHook | AfterHook[]
	/** Default CORS rule applied to routes that do not set one. */
	cors?: CorsRule
	/** Default cache rule applied to routes that do not set one. */
	cache?: CacheRule
	/** Default rate-limit rule applied to routes that do not set one. */
	rateLimit?: RateLimitRule
	/** Default produced media types for routes that do not set them. */
	produces?: string[]
}

/**
 * A compiled controller: its name, normalized prefix, and registered routes.
 *
 * @see defineController
 * @see RouteDefinition
 */
export interface Controller {
	/** The controller name (used as the default prefix). */
	name: string
	/** The normalized URL prefix (starts with `/`, no trailing slash). */
	prefix: string
	/** All routes registered through this controller. */
	routes: RouteDefinition[]
	/** Options the controller was declared with (kept for macro expansion). */
	options?: ControllerOptions
}

interface BuildScope {
	prefix: string
	beforeHandle: BeforeHook[]
	afterHandle: AfterHook[]
	middleware: (string | Middleware)[]
	schemas: RouteSchemas
}

function normalizePrefix(prefix: string): string {
	if (prefix.length === 0) return "/"
	const withSlash = prefix.startsWith("/") ? prefix : `/${prefix}`
	return withSlash.endsWith("/") && withSlash.length > 1 ? withSlash.slice(0, -1) : withSlash
}

function joinPath(prefix: string, path: string): string {
	const left = prefix === "/" ? "" : prefix
	const right = path.startsWith("/") ? path : `/${path}`
	const full = `${left}${right}`
	return full.length === 0 ? "/" : full
}

/**
 * Narrow `value` to a `RouteDefinition` when it structurally matches one.
 *
 * Used by `defineController` to collect routes returned explicitly from the
 * setup callback (e.g. `return { list: c.get(...) }`).
 *
 * @param value - The candidate value to test.
 * @returns `true` when `value` is a `RouteDefinition`.
 */
export function isRouteDefinition(value: unknown): value is RouteDefinition {
	return (
		typeof value === "object" &&
		value !== null &&
		"entry" in value &&
		"handler" in value &&
		typeof (value as { handler: unknown }).handler === "function"
	)
}

/** Merge two schema bags; route-level schemas win over scope/controller ones. */
function mergeSchemas(base: RouteSchemas, override: RouteSchemas): RouteSchemas {
	const merged: RouteSchemas = { ...base }
	if (override.body !== undefined) merged.body = override.body
	if (override.query !== undefined) merged.query = override.query
	if (override.params !== undefined) merged.params = override.params
	if (override.headers !== undefined) merged.headers = override.headers
	if (override.cookies !== undefined) merged.cookies = override.cookies
	return merged
}

function createBuilder(name: string, routes: RouteDefinition[], scope: BuildScope): ControllerBuilder {
	const make =
		(method: HttpMethod) =>
		(path: string, handler: RouteHandler, routeOptions: RouteOptions = {}): RouteDefinition => {
			const routeSchemas = schemasFromOptions(routeOptions)
			const entry: RouteManifestEntry = {
				method,
				path: joinPath(scope.prefix, path),
				tags: routeOptions.tags ?? [name],
				schemas: mergeSchemas(scope.schemas, routeSchemas),
			}
			if (routeOptions.permission !== undefined) entry.permission = routeOptions.permission
			if (routeOptions.summary !== undefined) entry.summary = routeOptions.summary
			if (routeOptions.description !== undefined) entry.description = routeOptions.description
			if (routeOptions.status !== undefined) entry.status = routeOptions.status
			if (routeOptions.operationId !== undefined) entry.operationId = routeOptions.operationId
			if (routeOptions.deprecated !== undefined) entry.deprecated = routeOptions.deprecated
			if (routeOptions.produces !== undefined) entry.produces = routeOptions.produces
			if (routeOptions.response !== undefined) entry.response = routeOptions.response
			if (routeOptions.cache !== undefined) entry.cache = routeOptions.cache
			if (routeOptions.cors !== undefined) entry.cors = routeOptions.cors
			if (routeOptions.rateLimit !== undefined) entry.rateLimit = routeOptions.rateLimit
			if (routeOptions.openAPI !== undefined) entry.openAPI = routeOptions.openAPI

			const definition: RouteDefinition = { entry, handler }
			const beforeHandle = [...scope.beforeHandle, ...toArray(routeOptions.beforeHandle)]
			// Implicit model binding: resolve the named model lazily (the registry
			// is populated during the model scan, after controllers are declared)
			// and attach the row to the context.
			if (routeOptions.bind !== undefined && routeOptions.bind !== false) {
				const spec = routeOptions.bind
				beforeHandle.push(async (ctx) => {
					const model = models().get(spec.model)
					if (model === undefined) return undefined
					const id = ctx.params[spec.param ?? "id"]
					if (id === undefined || id === "") return undefined
					const row = await model.findOrFail(id)
					;(ctx as unknown as Record<string, unknown>)[spec.key ?? spec.model] = row
					return undefined
				})
			}
			const afterHandle = [...scope.afterHandle, ...toArray(routeOptions.afterHandle)]
			const middleware = [...scope.middleware, ...(routeOptions.middleware ?? [])]
			if (beforeHandle.length > 0) definition.beforeHandle = beforeHandle
			if (afterHandle.length > 0) definition.afterHandle = afterHandle
			if (middleware.length > 0) definition.middleware = middleware
			definition.options = { ...routeOptions }
			routes.push(definition)
			return definition
		}

	const scopeSchemas = scope.schemas
	const builder: ControllerBuilder = {
		get: make("GET"),
		post: make("POST"),
		put: make("PUT"),
		patch: make("PATCH"),
		delete: make("DELETE"),
		head: make("HEAD"),
		options: make("OPTIONS"),
		method(verb, path, handler, routeOptions) {
			return make(verb)(path, handler, routeOptions)
		},
		all(path, handler, routeOptions) {
			return (["GET", "POST", "PUT", "PATCH", "DELETE"] as HttpMethod[]).map((verb) =>
				make(verb)(path, handler, routeOptions),
			)
		},
		ws(path, handler, routeOptions = {}) {
			const entry: RouteManifestEntry = {
				method: "GET",
				path: joinPath(scope.prefix, path),
				tags: routeOptions.tags ?? [name],
				schemas: mergeSchemas(scope.schemas, schemasFromOptions(routeOptions)),
				kind: "ws",
			}
			if (routeOptions.permission !== undefined) entry.permission = routeOptions.permission
			if (routeOptions.summary !== undefined) entry.summary = routeOptions.summary
			if (routeOptions.description !== undefined) entry.description = routeOptions.description
			const definition: RouteDefinition = {
				entry,
				handler: () => error("METHOD_NOT_ALLOWED", { message: "websocket upgrade required" }),
				ws: handler,
			}
			const beforeHandle = [...scope.beforeHandle, ...toArray(routeOptions.beforeHandle)]
			const middleware = [...scope.middleware, ...(routeOptions.middleware ?? [])]
			if (beforeHandle.length > 0) definition.beforeHandle = beforeHandle
			if (middleware.length > 0) definition.middleware = middleware
			definition.options = { ...routeOptions }
			routes.push(definition)
			return definition
		},
		guard<T>(options: GuardOptions, setup: (g: ControllerBuilder) => T): T {
			const nested: BuildScope = {
				prefix: scope.prefix,
				beforeHandle: [...scope.beforeHandle, ...toArray(options.beforeHandle)],
				afterHandle: [...scope.afterHandle, ...toArray(options.afterHandle)],
				middleware: [...scope.middleware, ...(options.middleware ?? [])],
				schemas: mergeSchemas(scopeSchemas, options.schemas ?? {}),
			}
			return setup(createBuilder(name, routes, nested))
		},
	}
	return builder
}

/**
 * Define a controller: a named group of routes sharing a URL prefix.
 *
 * The setup callback receives a `ControllerBuilder` whose `get/post/put/
 * patch/delete` methods register routes. A shorthand form returns an object
 * of these route definitions from the callback:
 *
 * ```ts
 * defineController('posts', (c) => ({
 *   list: c.get('/', listHandler),
 *   create: c.post('/', createHandler),
 * }))
 * ```
 *
 * Route paths are joined to the controller prefix (normalized to start with
 * `/` and drop trailing slashes). Routes inherit the controller's
 * `permission` and `tags` unless overridden per-route.
 *
 * @param name - The controller name; becomes the default URL prefix.
 * @param setup - Receives the builder and returns ignored/relevant values.
 * @param options - Prefix, tags, permission, and lifecycle configuration.
 * @returns The compiled `Controller`.
 *
 * @example
 * ```ts
 * export default defineController('users', (c) => ({
 *   list: c.get('/', async () => User.query().page()),
 *   get: c.get('/:id', async ({ params }) => User.findOrFail(params.id)),
 * }), { tags: ['users'] })
 * ```
 *
 * @see Controller
 * @see ControllerBuilder
 * @see ControllerOptions
 */
export function defineController(
	name: string,
	setup: (c: ControllerBuilder) => unknown,
	options: ControllerOptions = {},
): Controller {
	const prefix = normalizePrefix(options.prefix ?? name)
	const routes: RouteDefinition[] = []
	const scope: BuildScope = {
		prefix,
		beforeHandle: toArray(options.beforeHandle),
		afterHandle: toArray(options.afterHandle),
		middleware: options.middleware ?? [],
		schemas: {},
	}

	const builder = createBuilder(name, routes, scope)
	const returned = setup(builder)
	if (returned !== null && typeof returned === "object") {
		for (const value of Object.values(returned)) {
			if (isRouteDefinition(value) && !routes.includes(value)) routes.push(value)
		}
	}

	const controller: Controller = { name, prefix, routes, options }
	// Controller-level default permission/tags are applied to routes that did
	// not set their own (kept here rather than in the builder for clarity).
	if (options.permission !== undefined) {
		for (const route of routes) {
			if (route.entry.permission === undefined) route.entry.permission = options.permission
		}
	}
	if (options.tags !== undefined) {
		for (const route of routes) {
			if (route.entry.tags.length <= 1 && route.entry.tags[0] === name) route.entry.tags = options.tags
		}
	}
	for (const route of routes) {
		if (route.entry.cors === undefined && options.cors !== undefined) route.entry.cors = options.cors
		if (route.entry.cache === undefined && options.cache !== undefined) route.entry.cache = options.cache
		if (route.entry.rateLimit === undefined && options.rateLimit !== undefined) route.entry.rateLimit = options.rateLimit
		if (route.entry.produces === undefined && options.produces !== undefined) route.entry.produces = options.produces
	}
	return controller
}
