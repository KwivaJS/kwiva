// `compose(app)` — turns registered controllers + routes into a single
// `(Request) => Response` handler running the full owned lifecycle:
//   onRequest → onParse → onTransform → validation → onBeforeHandle
//   → handler → onAfterHandle → onResponse ; onError ; onStop
// Route matching uses `rou3` (the radix router h3/Nitro use).
// See docs/framework/foundation/04-framework-http.md and server/01-request-lifecycle.md.

import { logger, runWithCorrelation } from "@kwiva/core"
import { models as registeredModels } from "@kwiva/data"
import { validateSync, type ModelIR, type StandardSchema } from "@kwiva/schema"
import { addRoute, createRouter, findRoute } from "rou3"

import {
	attachContextValues,
	compileAppContext,
	type AppContextOptions,
} from "./app-context.js"
import { cacheKey, cachedResponse, withEtag, type CacheStore } from "./cache.js"
import {
	createContext,
	headersToRecord,
	waitUntilQueue,
	type RequestContext,
} from "./context.js"
import { parseCookies } from "./cookies.js"
import {
	HttpError,
	error,
	isErrorResponse,
	statusForCode,
	toErrorResponse,
	type ErrorIssue,
	type ErrorResponse,
} from "./error.js"
import type {
	AfterHook,
	BeforeHook,
	ErrorHook,
	Middleware,
	Resolver,
	ResponseHook,
	StopHook,
	TransformHook,
} from "./lifecycle.js"
import { toArray } from "./lifecycle.js"
import type { RouteDefinition, RouteSchemas } from "./manifest.js"
import { parseRequestBody, selectMediaType } from "./negotiate.js"
import { buildOpenApiDocument, renderOpenApiUi, type OpenApiInfo } from "./openapi.js"
import { parseQuery } from "./parse-query.js"
import { corsHeaders, corsPreflight, defaultRateLimitKey, rateLimiter } from "./security.js"
import type { Controller } from "./controller/define-controller.js"
import type { MacroRegistry } from "./controller/macro.js"
import type { WebSocketRoute } from "./ws.js"

export type { MacroRegistry } from "./controller/macro.js"

/**
 * The full set of routes, controllers, middleware, and kernel configuration
 * that compose into a single handler.
 *
 * @see compose
 * @see AppInput
 */
/**
 * OpenAPI serving configuration accepted by `compose`/`defineApp`.
 *
 * @see buildOpenApiDocument
 */
export interface OpenApiMountOptions {
	/** Enable the generated spec + UI endpoints. Defaults to `true` when the option is present. */
	enabled?: boolean
	/** Spec path. Defaults to `"/openapi.json"`. */
	path?: string
	/** API metadata. */
	info?: Partial<OpenApiInfo>
	/** Server URLs. */
	servers?: Array<{ url: string; description?: string }>
	/** Built-in UI: `"scalar"` (default), `"swagger"`, or `false`. */
	ui?: "scalar" | "swagger" | false
	/** Serve the spec in production? `false` (default) disables it there. */
	production?: false | "runtime"
	/** Models to expose under `components.schemas`. */
	models?: ModelIR[]
}

export interface AppDefinition extends AppContextOptions {
	/** Controllers whose routes are mounted into the pipeline. */
	controllers?: Controller[]
	/** Additional hand-declared routes (e.g. from `generateModelRoutes`). */
	routes?: RouteDefinition[]
	/** App-wide middleware stack (names resolve against this list). */
	middleware?: (string | Middleware)[]
	/** App-level reusable route macros. */
	macros?: MacroRegistry
	/** App-level error hook(s), run before the default taxonomy mapping. */
	onError?: ErrorHook | ErrorHook[]
	/** Shutdown hooks, run by `stop()`. */
	onStop?: StopHook | StopHook[]
	/** Per-request resolver(s) (alias of `resolve`, kept on the app context). */
	resolve?: Resolver | Resolver[]
	/** Mount the generated OpenAPI spec + UI. */
	openapi?: OpenApiMountOptions
	/** Response-cache backend (defaults to the shared in-memory store). */
	cacheStore?: CacheStore
	/**
	 * Server-rendered-page handler for non-API GET requests (e.g. from
	 * `@kwiva/react`'s `createSsrHandler`). Mounted as a `/**` catch-all that
	 * yields to more-specific API routes and never serves the API prefix.
	 */
	ssr?: (request: Request) => Response | Promise<Response>
	/** API route prefix excluded from the SSR catch-all (default `/api`). */
	apiPrefix?: string
	/**
	 * Auth contribution (e.g. `@kwiva/auth`'s `defineAuth`): a web-standard
	 * handler mounted at `basePath` (default `/api/auth`).
	 */
	auth?: AuthContribution
}

/**
 * The auth contribution shape mounted by `compose`/`defineApp`. Structural so
 * `@kwiva/http` need not depend on `@kwiva/auth`.
 *
 * @see AppDefinition.auth
 */
export interface AuthContribution {
	/** The web-standard auth handler. */
	handler(request: Request): Response | Promise<Response>
	/** Mount path prefix (default `/api/auth`). */
	basePath?: string
	/** Resolve a request's session (used to populate `ctx.session` at boot). */
	getSession?(request: Request): Promise<unknown | null>
}

/**
 * The input accepted by `compose()`.
 *
 * Either a full `AppDefinition` object, or a bare array of controllers
 * (equivalent to `{ controllers }`).
 *
 * @see compose
 */
export type AppInput = AppDefinition | Controller[]

/**
 * A compiled request handler: takes a standard `Request` and returns a
 * `Response`. This is the shape accepted by any web-standard runtime
 * (Bun.serve, Deno, Cloudflare Workers, etc.).
 *
 * @see compose
 */
export type FetchHandler = (request: Request) => Promise<Response>

/**
 * A compiled application: the `FetchHandler` plus lifecycle controls.
 *
 * @see compose
 */
export interface ComposedApp extends FetchHandler {
	/** Run all registered `onStop` hooks (server shutdown). */
	stop(): Promise<void>
	/** WebSocket routes declared via `c.ws(...)`, for the transport adapter. */
	readonly webSockets: WebSocketRoute[]
}

interface RoutePlan {
	route: RouteDefinition
	onRequest: BeforeHook[]
	onParse: BeforeHook[]
	onTransform: TransformHook[]
	beforeHandle: BeforeHook[]
	afterHandle: AfterHook[]
	onResponse: ResponseHook[]
	onError: ErrorHook[]
}

function collectIssues(schema: StandardSchema<unknown>, value: unknown, scope: string): ErrorIssue[] {
	const result = validateSync(schema, value)
	if (result.success) return []
	return result.issues.map((issue) => ({
		path: issue.path.length > 0 ? issue.path : [scope],
		message: issue.message,
	}))
}

function validateRoute(
	schemas: RouteSchemas,
	input: { params: unknown; query: unknown; body: unknown; headers: unknown; cookies: unknown },
): ErrorIssue[] | null {
	const issues: ErrorIssue[] = []
	if (schemas.params !== undefined) issues.push(...collectIssues(schemas.params, input.params, "params"))
	if (schemas.query !== undefined) issues.push(...collectIssues(schemas.query, input.query, "query"))
	if (schemas.body !== undefined) issues.push(...collectIssues(schemas.body, input.body, "body"))
	if (schemas.headers !== undefined) issues.push(...collectIssues(schemas.headers, input.headers, "headers"))
	if (schemas.cookies !== undefined) issues.push(...collectIssues(schemas.cookies, input.cookies, "cookies"))
	return issues.length > 0 ? issues : null
}

function finalize(
	body: ErrorResponse | unknown,
	status: number,
	requestId: string,
	extraHeaders: Record<string, string> = {},
): Response {
	const headers = new Headers({ "content-type": "application/json", "x-request-id": requestId })
	for (const [key, value] of Object.entries(extraHeaders)) headers.set(key, value)
	if (status === 204) return new Response(null, { status, headers })
	return new Response(JSON.stringify(body), { status, headers })
}

function shapeResult(result: unknown, ctx: RequestContext, requestId: string, route: RouteDefinition): Response {
	if (result instanceof Response) {
		if (!result.headers.has("x-request-id")) result.headers.set("x-request-id", requestId)
		return result
	}
	if (isErrorResponse(result)) {
		const status = statusForCode(result.error.code)
		return finalize(result, status, requestId, ctx.set.headers)
	}
	const explicit = ctx.set.status
	const declared = route.entry.status
	const status =
		explicit !== 200
			? explicit
			: declared !== undefined
				? declared
				: ctx.method === "POST"
					? 201
					: 200
	return finalize(result ?? null, status, requestId, ctx.set.headers)
}

/** Expand app-level macros onto every route's lifecycle scope. */
function expandMacros(routes: RouteDefinition[], macros: MacroRegistry): void {
	for (const route of routes) {
		if (route.options === undefined) continue
		route.beforeHandle ??= []
		route.afterHandle ??= []
		route.middleware ??= []
		const applyCtx = {
			beforeHandle: route.beforeHandle,
			afterHandle: route.afterHandle,
			middleware: route.middleware,
		}
		for (const [key, value] of Object.entries(route.options)) {
			const macro = macros[key]
			if (macro === undefined) continue
			if (typeof macro === "function") macro(value, applyCtx)
			else macro.apply(value, applyCtx)
		}
	}
}

function middlewareRegistry(routes: RouteDefinition[], global: (string | Middleware)[]): Map<string, Middleware> {
	const registry = new Map<string, Middleware>()
	for (const mw of global) if (typeof mw !== "string") registry.set(mw.name, mw)
	for (const route of routes) {
		for (const mw of route.middleware ?? []) if (typeof mw !== "string") registry.set(mw.name, mw)
	}
	return registry
}

function resolveMiddleware(
	refs: (string | Middleware)[],
	registry: Map<string, Middleware>,
): Middleware[] {
	return refs.map((ref) => {
		if (typeof ref !== "string") return ref
		const found = registry.get(ref)
		if (found === undefined) {
			throw new Error(`unknown middleware "${ref}" — register it in defineApp({ middleware: [...] })`)
		}
		return found
	})
}

/** Run hooks that may short-circuit. Returns the first non-undefined result. */
async function runShortCircuit(hooks: BeforeHook[], ctx: RequestContext): Promise<unknown> {
	for (const hook of hooks) {
		const out = await hook(ctx)
		if (out !== undefined) return out
	}
	return undefined
}

/** Run transform hooks, merging plain-object results onto the context. */
async function runTransforms(hooks: TransformHook[], ctx: RequestContext): Promise<unknown> {
	for (const hook of hooks) {
		const out = await hook(ctx)
		if (out === undefined) continue
		if (out instanceof Response || isErrorResponse(out)) return out
		if (typeof out === "object" && out !== null) attachContextValues(ctx, out as Record<string, unknown>)
	}
	return undefined
}

/** Run after-handle hooks, threading the result through each. */
async function runAfterHandle(hooks: AfterHook[], ctx: RequestContext, result: unknown): Promise<unknown> {
	let current = result
	for (const hook of hooks) {
		const out = await hook(ctx, current)
		if (out !== undefined) current = out
	}
	return current
}

/** Run response hooks, threading the Response through each. */
async function runResponse(hooks: ResponseHook[], ctx: RequestContext, response: Response): Promise<Response> {
	let current = response
	for (const hook of hooks) {
		const out = await hook(ctx, current)
		if (out instanceof Response) current = out
	}
	return current
}

/** Build the generated OpenAPI spec + UI route definitions. */
function openapiRouteDefinitions(options: OpenApiMountOptions, routes: RouteDefinition[]): RouteDefinition[] {
	const specPath = options.path ?? "/openapi.json"
	const entries = routes.map((route) => route.entry)
	const models = options.models ?? [...registeredModels().values()].map((model) => model.ir)
	const build = (): Record<string, unknown> =>
		buildOpenApiDocument({ routes: entries, models, info: options.info, servers: options.servers })
	const definitions: RouteDefinition[] = [
		{
			entry: { method: "GET", path: specPath, tags: ["openapi"], schemas: {}, summary: "OpenAPI document" },
			handler: () => Response.json(build()),
		},
	]
	if (options.ui !== false) {
		const ui = options.ui ?? "scalar"
		definitions.push({
			entry: { method: "GET", path: `/${ui}`, tags: ["openapi"], schemas: {}, summary: "API reference UI" },
			handler: () =>
				new Response(renderOpenApiUi(ui, specPath), {
					headers: { "content-type": "text/html; charset=utf-8" },
				}),
		})
	}
	return definitions
}

function planRoute(
	route: RouteDefinition,
	global: (string | Middleware)[],
	registry: Map<string, Middleware>,
): RoutePlan {
	const mws = resolveMiddleware([...global, ...(route.middleware ?? [])], registry)
	return {
		route,
		onRequest: mws.flatMap((mw) => toArray(mw.onRequest)),
		onParse: mws.flatMap((mw) => toArray(mw.onParse)),
		onTransform: mws.flatMap((mw) => toArray(mw.onTransform)),
		beforeHandle: [...mws.flatMap((mw) => toArray(mw.onBeforeHandle)), ...(route.beforeHandle ?? [])],
		afterHandle: [...(route.afterHandle ?? []), ...mws.flatMap((mw) => toArray(mw.onAfterHandle))],
		onResponse: mws.flatMap((mw) => toArray(mw.onResponse)),
		onError: mws.flatMap((mw) => toArray(mw.onError)),
	}
}

/**
 * Build the owned HTTP pipeline: controllers, routes, middleware, macros, and
 * app context become a single `ComposedApp`.
 *
 * For each request the pipeline runs the documented lifecycle in order, with
 * short-circuit semantics at every pre-handle stage, a typed error path routed
 * through `onError` before the taxonomy mapping, and a post-response
 * `waitUntil` drain.
 *
 * @param input - The app definition (or a bare array of controllers).
 * @returns A compiled `ComposedApp` ready to serve requests.
 *
 * @see AppDefinition
 * @see AppInput
 * @see defineController
 */
export function compose(input: AppInput): ComposedApp {
	const def: AppDefinition = Array.isArray(input) ? { controllers: input } : input
	const controllers = def.controllers ?? []
	const extraRoutes = def.routes ?? []
	const routes = [...controllers.flatMap((controller) => controller.routes), ...extraRoutes]
	const macros = def.macros ?? {}
	expandMacros(routes, macros)
	// Mount the auth engine handler at its base path (all methods).
	if (def.auth !== undefined) {
		const auth = def.auth
		const base = (auth.basePath ?? "/api/auth").replace(/\/+$/, "")
		for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const) {
			routes.push({
				entry: { method, path: `${base}/**`, tags: ["auth"], schemas: {}, rawBody: true },
				handler: (ctx) => auth.handler(ctx.request),
			})
		}
	}
	// SSR catch-all for non-API GET requests (more-specific routes win in rou3).
	if (def.ssr !== undefined) {
		const ssr = def.ssr
		const apiPrefix = (def.apiPrefix ?? "/api").replace(/\/+$/, "")
		routes.push({
			entry: { method: "GET", path: "/**", tags: ["ssr"], schemas: {} },
			handler: (ctx) => {
				if (apiPrefix.length > 0 && (ctx.path === apiPrefix || ctx.path.startsWith(`${apiPrefix}/`))) {
					return error("NOT_FOUND", { requestId: ctx.requestId })
				}
				return ssr(ctx.request)
			},
		})
	}
	if (def.openapi !== undefined && def.openapi.enabled !== false) {
		routes.push(...openapiRouteDefinitions(def.openapi, routes))
	}

	const globalMiddleware = def.middleware ?? []
	const registry = middlewareRegistry(routes, globalMiddleware)
	const plans = new Map<RouteDefinition, RoutePlan>()
	for (const route of routes) plans.set(route, planRoute(route, globalMiddleware, registry))

	const appContext = compileAppContext(def)
	const appOnError = toArray(def.onError)
	const onStop = toArray(def.onStop)

	const router = createRouter<RouteDefinition>()
	for (const route of routes) addRoute(router, route.entry.method, route.entry.path, route)

	async function handle(request: Request): Promise<Response> {
		const requestId = request.headers.get("x-request-id") ?? `req_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`
		const url = new URL(request.url)

		const matched = findRoute(router, request.method, url.pathname)
		if (matched === undefined) {
			// CORS preflight for routes flagged with a `cors` rule. Match across
			// methods so parameterized routes (`/:id`) are found too.
			if (request.method === "OPTIONS") {
				for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"] as const) {
					const candidate = findRoute(router, method, url.pathname)
					if (candidate !== undefined && candidate.data.entry.cors !== undefined) {
						const preflight = corsPreflight(request, candidate.data.entry.cors)
						if (preflight !== undefined) return preflight
						break
					}
				}
			}
			return finalize(error("NOT_FOUND", { requestId }), 404, requestId)
		}
		const route = matched.data
		const plan = plans.get(route)!
		const params = matched.params ?? {}

		const query = parseQuery(url.search)
		const cookies = parseCookies(request.headers.get("cookie"))
		const headers = headersToRecord(request.headers)

		let body: unknown
		try {
			// Raw-body routes (e.g. the mounted auth engine) keep the stream unread.
			body = route.entry.rawBody === true ? undefined : await parseRequestBody(request)
		} catch {
			return finalize(error("BAD_REQUEST", { message: "malformed request body", requestId }), 400, requestId)
		}

		const ctx = createContext({
			request,
			path: url.pathname,
			params,
			query,
			body,
			headers,
			cookies,
			requestId,
			state: appContext.seedState(),
			extras: appContext.decorations(),
		})

		if (route.entry.cors !== undefined) Object.assign(ctx.set.headers, corsHeaders(request, route.entry.cors))
		if (route.entry.rateLimit !== undefined) {
			const rule = route.entry.rateLimit
			const key = `${route.entry.path}:${rule.key !== undefined ? rule.key(ctx) : defaultRateLimitKey(ctx)}`
			const result = rateLimiter.check(key, rule)
			ctx.set.headers["x-ratelimit-limit"] = String(rule.max)
			ctx.set.headers["x-ratelimit-remaining"] = String(result.remaining)
			if (!result.allowed) {
				ctx.set.headers["retry-after"] = String(result.retryAfter)
				return finalize(error("RATE_LIMITED", { requestId }), 429, requestId, ctx.set.headers)
			}
		}

		try {
			return await runWithCorrelation(
				{ requestId, route: route.entry.path, method: request.method },
				() => pipeline(plan, ctx, requestId),
			)
		} catch (thrown) {
			return errorPath(plan, ctx, requestId, thrown)
		}
	}

	async function pipeline(plan: RoutePlan, ctx: RequestContext, requestId: string): Promise<Response> {
		const shortRequest = await runShortCircuit(plan.onRequest, ctx)
		if (shortRequest !== undefined) return await finish(plan, ctx, requestId, shortRequest)

		const shortParse = await runShortCircuit(plan.onParse, ctx)
		if (shortParse !== undefined) return await finish(plan, ctx, requestId, shortParse)

		const resolved = await appContext.resolve(ctx)
		attachContextValues(ctx, resolved)

		const shortTransform = await runTransforms(plan.onTransform, ctx)
		if (shortTransform !== undefined) return await finish(plan, ctx, requestId, shortTransform)

		const issues = validateRoute(plan.route.entry.schemas, {
			params: ctx.params,
			query: ctx.query,
			body: ctx.body,
			headers: ctx.headers,
			cookies: ctx.cookies,
		})
		if (issues !== null) {
			return await finish(plan, ctx, requestId, error("VALIDATION", { issues, requestId }))
		}

		const produces = plan.route.entry.produces
		if (produces !== undefined && produces.length > 0) {
			const accept = ctx.request.headers.get("accept")
			if (accept !== null && selectMediaType(accept, produces) === null) {
				ctx.set.headers["vary"] = "Accept"
				return await finish(plan, ctx, requestId, error("NOT_ACCEPTABLE", { requestId }))
			}
		}

		const shortGuard = await runShortCircuit(plan.beforeHandle, ctx)
		if (shortGuard !== undefined) return await finish(plan, ctx, requestId, shortGuard)

		const cacheRule = plan.route.entry.cache
		if (cacheRule !== undefined) {
			// Produce the finished response lazily so the handler + after-handle +
			// response hooks run exactly once, and only on a cache miss.
			const produce = async (): Promise<Response> => {
				const shaped = await shapeResult(
					await runAfterHandle(plan.afterHandle, ctx, await plan.route.handler(ctx)),
					ctx,
					requestId,
					plan.route,
				)
				return runResponse(plan.onResponse, ctx, shaped)
			}
			const key = cacheKey(ctx.method, new URL(ctx.request.url), cacheRule)
			const cached = await cachedResponse(key, ctx.request, produce, {
				rule: cacheRule,
				store: def.cacheStore,
			})
			drainWaitUntil(ctx)
			return cached.response
		}

		const result = await plan.route.handler(ctx)
		return await finish(plan, ctx, requestId, result)
	}

	async function finish(
		plan: RoutePlan,
		ctx: RequestContext,
		requestId: string,
		result: unknown,
	): Promise<Response> {
		const after = await runAfterHandle(plan.afterHandle, ctx, result)
		let response = shapeResult(after, ctx, requestId, plan.route)
		response = await runResponse(plan.onResponse, ctx, response)
		if (ctx.method === "GET" && plan.route.entry.cache === undefined) {
			const contentType = response.headers.get("content-type") ?? ""
			if (response.status === 200 && contentType.includes("application/json")) {
				response = await withEtag(ctx.request, response)
			}
		}
		drainWaitUntil(ctx)
		return response
	}

	async function errorPath(
		plan: RoutePlan,
		ctx: RequestContext,
		requestId: string,
		thrown: unknown,
	): Promise<Response> {
		try {
			for (const hook of [...appOnError, ...plan.onError]) {
				const out = await hook(thrown, ctx)
				if (out !== undefined) {
					const response = shapeResult(out, ctx, requestId, plan.route)
					drainWaitUntil(ctx)
					return response
				}
			}
		} catch (hookError) {
			return finalize(
				toErrorResponse(hookError, requestId, { exposeInternals: true }),
				500,
				requestId,
				ctx.set.headers,
			)
		}
		const response = toErrorResponse(thrown, requestId, { exposeInternals: true })
		const status = thrown instanceof HttpError ? thrown.status : statusForCode(response.error.code)
		logger.error(
			{
				requestId,
				code: response.error.code,
				route: plan.route.entry.path,
				method: plan.route.entry.method,
				status,
			},
			"request failed",
		)
		const shaped = finalize(response, status, requestId, ctx.set.headers)
		drainWaitUntil(ctx)
		return shaped
	}

	function drainWaitUntil(ctx: RequestContext): void {
		const pending = waitUntilQueue(ctx)
		if (pending.length > 0) void Promise.allSettled(pending)
	}

	;(handle as ComposedApp).stop = async () => {
		for (const hook of onStop) await hook()
	}
	;(handle as unknown as { webSockets: WebSocketRoute[] }).webSockets = routes
		.filter((route) => route.entry.kind === "ws" && route.ws !== undefined)
		.map((route) => ({
			path: route.entry.path,
			handler: route.ws!,
			...(route.entry.permission !== undefined ? { permission: route.entry.permission } : {}),
		}))

	return handle as ComposedApp
}
