// `defineApp` — the kernel that composes config, models, HTTP, middleware, and
// providers into one runnable application. See platform/07-application-composition.md.
//
// Only public factory is `defineApp` (ADR-0019); it returns a `KwivaApp` whose
// `compose()` builds the pipeline and whose `boot()` runs the 8-step sequence.

import type { Model } from "@kwiva/data"

import { compose, type AppDefinition, type AuthContribution, type ComposedApp } from "./compose.js"
import { boot, type BootOptions, type BootedApp } from "./boot.js"

/**
 * A provider contribution booted during step 6 of the boot sequence.
 *
 * @see defineApp
 */
export interface Provider {
	/** A human-readable provider name (for logs/errors). */
	name?: string
	/** Boot the provider (step 6). */
	boot?: () => void | Promise<void>
	/** Stop the provider (shutdown). */
	stop?: () => void | Promise<void>
}

/**
 * Options accepted by `defineApp`.
 *
 * Extends the HTTP `AppDefinition` with models, providers, and the auth slot
 * (wired in B018). Everything else (middleware, macros, state, decorate,
 * resolve, onError, onStop) is inherited from `AppDefinition`.
 *
 * @see defineApp
 * @see AppDefinition
 */
export interface DefineAppOptions extends AppDefinition {
	/** Explicit model list; when omitted, models are scanned from disk. */
	models?: Model[]
	/** Provider contributions (telemetry, queue, storage, ...). */
	providers?: Provider[]
	/** Auth configuration slot (e.g. `@kwiva/auth`'s `defineAuth`). */
	auth?: AuthContribution
	/** Enabled modules (contributions merge at boot; wired in B034). */
	modules?: unknown[]
}

/**
 * The compiled application kernel.
 *
 * @see defineApp
 */
export interface KwivaApp {
	/** Brand marking this as a Kwiva app. */
	readonly __kwivaApp: true
	/** The raw definition. */
	readonly options: DefineAppOptions
	/** Build the composed HTTP pipeline from the definition as-is. */
	compose(): ComposedApp
	/** Run the full 8-step boot sequence. */
	boot(options?: BootOptions): Promise<BootedApp>
}

/**
 * Define a Kwiva application kernel.
 *
 * ```ts
 * // src/bootstrap/app.ts
 * import { defineApp } from '@kwiva/http'
 * export const app = defineApp({
 *   state: { startedAt: Date.now() },
 *   decorate: { client },
 *   resolve: async ({ headers }) => ({ tenant: resolveTenant(headers) }),
 * })
 * ```
 *
 * @param options - Models, controllers, middleware, providers, and context.
 * @returns A `KwivaApp`.
 *
 * @see KwivaApp
 * @see DefineAppOptions
 */
export function defineApp(options: DefineAppOptions = {}): KwivaApp {
	const app: KwivaApp = {
		__kwivaApp: true,
		options,
		compose() {
			return compose(options)
		},
		boot(bootOptions?: BootOptions) {
			return boot(app, bootOptions)
		},
	}
	return app
}
