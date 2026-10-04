// The lifecycle contract: middleware, guards, macros, and per-request hooks.
// Mirrors the Elysia-parity sequence documented in
// docs/framework/foundation/04-framework-http.md and server/01-request-lifecycle.md.

import type { RequestContext } from "./context.js"

/**
 * The named lifecycle stages, in execution order.
 *
 * @see MiddlewareHooks
 */
export type LifecycleStage =
	| "onRequest"
	| "onParse"
	| "onTransform"
	| "onBeforeHandle"
	| "onAfterHandle"
	| "onResponse"
	| "onError"
	| "onStop"

/**
 * A hook that may short-circuit the pipeline by returning a `Response` or a
 * structured error payload. Returning `undefined` continues the chain.
 *
 * @see RequestContext
 */
export type BeforeHook = (ctx: RequestContext) => unknown | Promise<unknown>

/**
 * A transform hook (runs before validation). May mutate `ctx` in place or
 * return a plain object whose keys are merged onto the context.
 */
export type TransformHook = (ctx: RequestContext) => unknown | Promise<unknown>

/**
 * An after-handle hook: receives the shaped result and may return a
 * replacement value.
 */
export type AfterHook = (ctx: RequestContext, result: unknown) => unknown | Promise<unknown>

/**
 * A response hook: receives the final `Response` and may return a replacement.
 */
export type ResponseHook = (
	ctx: RequestContext,
	response: Response,
) => Response | void | Promise<Response | void>

/**
 * An error hook: maps any thrown value to a response-like value. Returning
 * `undefined` defers to the next hook / the default taxonomy mapping.
 */
export type ErrorHook = (error: unknown, ctx: RequestContext) => unknown | Promise<unknown>

/** A shutdown hook registered with `onStop`. */
export type StopHook = () => void | Promise<void>

/**
 * The set of lifecycle hooks a middleware may implement.
 *
 * @see defineMiddleware
 * @see Middleware
 */
export interface MiddlewareHooks {
	/** Runs first, before routing/parsing. */
	onRequest?: BeforeHook | BeforeHook[]
	/** Runs after body parsing (before transform). */
	onParse?: BeforeHook | BeforeHook[]
	/** Runs after parsing, before validation; may mutate input. */
	onTransform?: TransformHook | TransformHook[]
	/** Runs after validation, before the handler (guards). */
	onBeforeHandle?: BeforeHook | BeforeHook[]
	/** Runs after the handler, before response shaping. */
	onAfterHandle?: AfterHook | AfterHook[]
	/** Runs last, on the shaped response. */
	onResponse?: ResponseHook | ResponseHook[]
	/** Maps a thrown value to a response-like value. */
	onError?: ErrorHook | ErrorHook[]
	/** Runs on server shutdown. */
	onStop?: StopHook | StopHook[]
}

/**
 * A named, reusable set of lifecycle hooks.
 *
 * @see defineMiddleware
 * @see MiddlewareHooks
 */
export interface Middleware extends MiddlewareHooks {
	/** The unique middleware name (used in `middleware: ['name']`). */
	readonly name: string
}

/**
 * The mutation target handed to a macro when it expands onto a route.
 *
 * Macros push lifecycle hooks or reference other middleware onto the route
 * being declared, e.g. `auth: true` pushes `requireAuth` onto `beforeHandle`.
 *
 * @see MacroFn
 */
export interface MacroApplyContext {
	/** Route-level pre-handler hooks (guards). */
	beforeHandle: BeforeHook[]
	/** Route-level post-handler hooks. */
	afterHandle: AfterHook[]
	/** Route-level middleware references (names or objects). */
	middleware: (string | Middleware)[]
}

/**
 * An app-level reusable route option.
 *
 * @param value - The value supplied for this macro key on a route.
 * @param route - The route's mutable lifecycle scope.
 *
 * @see defineMacro
 */
export type MacroFn = (value: unknown, route: MacroApplyContext) => void

/**
 * Per-request resolution: derives typed context values from the request.
 *
 * @see defineApp
 */
export type Resolver = (
	ctx: RequestContext,
) => Record<string, unknown> | Promise<Record<string, unknown>>

/** Normalize a hook-or-hooks field into a flat array. */
export function toArray<T>(value: T | T[] | undefined): T[] {
	if (value === undefined) return []
	return Array.isArray(value) ? value : [value]
}
