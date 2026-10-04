// `defineMiddleware` — a named, reusable set of lifecycle hooks.
// See docs/framework/foundation/04-framework-http.md and server/01-request-lifecycle.md.

import type { LifecycleStage, Middleware, MiddlewareHooks } from "../lifecycle.js"

/**
 * Create a named middleware from a set of lifecycle hooks.
 *
 * ```ts
 * export const auth = defineMiddleware('auth', {
 *   onBeforeHandle: ({ session }) => {
 *     if (!session) return error('UNAUTHORIZED')
 *   },
 * })
 * ```
 *
 * @param name - The unique middleware name (referenced by `middleware: ['name']`).
 * @param hooks - The lifecycle hooks this middleware implements.
 * @returns A `Middleware` object.
 *
 * @see Middleware
 * @see MiddlewareHooks
 */
function middleware(name: string, hooks: MiddlewareHooks = {}): Middleware {
	return { name, ...hooks }
}

/**
 * Create a middleware implementing a single lifecycle stage.
 *
 * ```ts
 * const lag = defineMiddleware.on('onRequest', () => { ... }, 'lag')
 * ```
 *
 * @param stage - The lifecycle stage this middleware hooks.
 * @param hook - The single stage hook.
 * @param name - Optional middleware name (defaults to `middleware:<stage>`).
 * @returns A `Middleware` object.
 */
function on(stage: LifecycleStage, hook: unknown, name?: string): Middleware {
	return middleware(name ?? `middleware:${stage}`, { [stage]: hook } as MiddlewareHooks)
}

/**
 * `defineMiddleware(name, hooks)` with a `.on(stage, hook, name?)` variant.
 *
 * @see middleware
 * @see on
 */
export const defineMiddleware: {
	(name: string, hooks?: MiddlewareHooks): Middleware
	on: typeof on
} = Object.assign(middleware, { on })
