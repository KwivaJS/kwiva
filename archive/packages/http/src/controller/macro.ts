// App-level route macros. A macro is a reusable route option that expands
// onto a route's lifecycle arrays at compose time, e.g. `auth: true` pushes
// `requireAuth` onto `beforeHandle`. See foundation/04-framework-http.md.

import type { MacroApplyContext, MacroFn } from "../lifecycle.js"

/**
 * A typed macro definition produced by `defineMacro`.
 *
 * @typeParam Value - The value type accepted for this macro key on a route.
 *
 * @see defineMacro
 */
export interface Macro<Value = unknown> {
	/** The macro's option key. */
	readonly name: string
	/** Phantom carrier for the accepted value type (never set at runtime). */
	readonly __value?: Value
	/** Expand this macro onto a route's lifecycle scope. */
	apply(value: Value, route: MacroApplyContext): void
}

/**
 * Define a typed macro option.
 *
 * The declared `Value` participates in `MacroOptions` so route option objects
 * can be typechecked against the app's macro signatures.
 *
 * ```ts
 * const auth = defineMacro('auth', (required: boolean, route) => {
 *   if (required) route.beforeHandle.push(requireAuth)
 * })
 * ```
 *
 * @param name - The route option key.
 * @param apply - The expansion function.
 * @returns A `Macro<Value>`.
 */
export function defineMacro<Value>(
	name: string,
	apply: (value: Value, route: MacroApplyContext) => void,
): Macro<Value> {
	return {
		name,
		apply: apply as (value: unknown, route: MacroApplyContext) => void,
	}
}

/** Any macro, regardless of its declared value type. */
export interface AnyMacro {
	/** The macro's option key. */
	readonly name: string
	/** Expand this macro onto a route's lifecycle scope. */
	apply(value: unknown, route: MacroApplyContext): void
}

/** A collection of macros keyed by name (as passed to `defineApp({ macros })`). */
export type MacroRegistry = Record<string, AnyMacro | MacroFn>

/**
 * Identity helper that preserves the concrete macro types of a registry.
 *
 * ```ts
 * const macros = macrosOf({ auth, cache })
 * const options: MacroOptions<typeof macros> = { auth: true, cache: 60 }
 * ```
 */
export function macrosOf<M extends MacroRegistry>(macros: M): M {
	return macros
}

/**
 * The route option shape implied by a macro registry: each macro becomes an
 * optional key typed to its declared `Value`.
 */
export type MacroOptions<M extends MacroRegistry> = {
	[K in keyof M]?: M[K] extends Macro<infer V> ? V : M[K] extends (value: infer V, ...rest: never[]) => void ? V : never
}
