// `guard()` — apply middleware/hooks/schemas to a group of routes (nestable).
// See docs/framework/foundation/04-framework-http.md.

import type { ControllerBuilder, GuardOptions } from "./define-controller.js"

export type { GuardOptions } from "./define-controller.js"

/**
 * Standalone guard helper, equivalent to `builder.guard(options, setup)`.
 *
 * Prefer the builder method (`c.guard(...)`) inside `defineController`; this
 * free function exists for composing route groups programmatically.
 *
 * @param builder - The controller builder to scope.
 * @param options - Middleware/hooks/schemas applied to the scope.
 * @param setup - Receives the scoped builder.
 * @returns Whatever `setup` returns.
 *
 * @see ControllerBuilder.guard
 */
export function guard<T>(
	builder: ControllerBuilder,
	options: GuardOptions,
	setup: (g: ControllerBuilder) => T,
): T {
	return builder.guard(options, setup)
}
