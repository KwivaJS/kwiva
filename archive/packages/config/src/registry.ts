// The runtime config registry — config modules register here when loaded so
// that `config()` / `env()` can read them anywhere. See application/03.

import type { ConfigModule } from "./define-config.js"

/**
 * A registered config module plus the source file that declared it.
 *
 * @see registerConfigModule
 */
export interface RegisteredConfigModule {
	/** The config module. */
	module: ConfigModule
	/** The source file (for the missing-env table and errors). */
	source: string
}

const registry = new Map<string, RegisteredConfigModule>()

/**
 * Register a config module under its domain.
 *
 * @param module - The config module.
 * @param source - The declaring file path (e.g. `src/config/database.ts`).
 */
export function registerConfigModule(module: ConfigModule, source: string): void {
	registry.set(module.domain, { module, source })
}

/**
 * All registered config modules (domain → registration).
 *
 * @returns The registry.
 */
export function getConfigModules(): ReadonlyMap<string, RegisteredConfigModule> {
	return registry
}

/**
 * Clear the config registry (tests, hot reload).
 */
export function resetConfigRegistry(): void {
	registry.clear()
}

/**
 * Look up a registered module by domain.
 *
 * @param domain - The domain key.
 * @returns The registration, or `undefined`.
 */
export function getConfigModule(domain: string): RegisteredConfigModule | undefined {
	return registry.get(domain)
}
