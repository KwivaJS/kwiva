// App-level context primitives: `state`, `decorate`, `resolve`.
// See docs/framework/foundation/04-framework-http.md and platform/07-application-composition.md.

import type { RequestContext } from "./context.js"
import type { Resolver } from "./lifecycle.js"
import { toArray } from "./lifecycle.js"

/**
 * The app-context contribution to `defineApp`.
 *
 * @see defineApp
 */
export interface AppContextOptions {
	/** App-wide mutable state, seeded onto `ctx.state`. */
	state?: Record<string, unknown>
	/** Singletons attached directly to every request context (`ctx.<key>`). */
	decorate?: Record<string, unknown>
	/** Per-request derivations merged onto the context (`ctx.<key>`). */
	resolve?: Resolver | Resolver[]
}

/**
 * A compiled app context: known at boot, applied per request.
 *
 * @see compileAppContext
 */
export interface CompiledAppContext {
	/** A fresh per-request state seed (shallow copy of the app state). */
	seedState(): Record<string, unknown>
	/** The decorated singletons (attached directly to the context). */
	decorations(): Record<string, unknown>
	/** Run every resolver and merge the results. */
	resolve(ctx: RequestContext): Promise<Record<string, unknown>>
}

/**
 * Compile `defineApp`'s state/decorate/resolve into per-request operations.
 *
 * @param options - The app-context options.
 * @returns A `CompiledAppContext`.
 */
export function compileAppContext(options: AppContextOptions = {}): CompiledAppContext {
	const state = options.state ?? {}
	const decorate = options.decorate ?? {}
	const resolvers = toArray(options.resolve)
	return {
		seedState: () => ({ ...state }),
		decorations: () => ({ ...decorate }),
		async resolve(ctx: RequestContext): Promise<Record<string, unknown>> {
			if (resolvers.length === 0) return {}
			const parts = await Promise.all(resolvers.map((resolver) => resolver(ctx)))
			const merged: Record<string, unknown> = {}
			for (const part of parts) Object.assign(merged, part)
			return merged
		},
	}
}

/** Attach resolved/decorated values onto a mutable context. */
export function attachContextValues(ctx: RequestContext, values: Record<string, unknown>): void {
	const target = ctx as unknown as Record<string, unknown>
	for (const [key, value] of Object.entries(values)) {
		target[key] = value
	}
}
