// `defineConfig` — the two call shapes documented in application/03-configuration.md:
//   1. `defineConfig('<domain>', { defaults, env })`  — a src/config/*.ts module
//   2. `defineConfig({ load, routes, deploy, build, modules })` — the kwiva.config.ts entry
// Disambiguated by argument shape (ADR-0012, ADR-0020).

import type { RouteRulesMap } from "@kwiva/core"

/**
 * How an env var maps onto a config module:
 * a flat key within the domain (e.g. `url`) and its environment variable name.
 *
 * @see ConfigModule
 */
export type ConfigEnvMap = Record<string, string>

/**
 * A config module: the default export of a `src/config/*.ts` file.
 *
 * @typeParam Defaults - The shape of the module's default values.
 *
 * @see defineConfig
 */
export interface ConfigModule<Defaults extends Record<string, unknown> = Record<string, unknown>> {
	/** Brand marking this as a Kwiva config module. */
	readonly __kwivaConfigModule: true
	/** The domain key (`database`, `app`, ...). */
	readonly domain: string
	/** The module's default values. */
	readonly defaults: Defaults
	/** Env-var mapping (config key within domain → env var name). */
	readonly env: ConfigEnvMap
}

/**
 * Options for a `src/config/*.ts` module.
 *
 * @see defineConfig
 */
export interface ConfigModuleOptions<Defaults extends Record<string, unknown> = Record<string, unknown>> {
	/** Default values, used when no inline option or env override applies. */
	defaults?: Defaults
	/** Env-var mapping for this domain. */
	env?: ConfigEnvMap
}

/**
 * Options for the `kwiva.config.ts` entry file.
 *
 * @see defineConfig
 */
export interface KwivaConfigOptions {
	/** The config folder to load (default `./src/config`). */
	load?: string
	/**
	 * Engine-grade route rules keyed by URL pattern (build-time).
	 *
	 * The primary home for `isr`/`swr`/`static`/`prerender`/`redirect`/`proxy`/
	 * `headers`, plus path-scoped `cache`/`cors`/`rateLimit`. Inline options on
	 * `defineController` / `defineModel` override the matching pattern
	 * (ADR-0020). Mapped onto Nitro `routeRules` at build time.
	 */
	routes?: RouteRulesMap
	/** Deploy target configuration. */
	deploy?: { preset?: string; [key: string]: unknown }
	/** Full inline build options (ADR-0021 escape hatch). */
	build?: Record<string, unknown>
	/** Enabled modules (module contributions merge at boot). */
	modules?: unknown[]
}

/**
 * The compiled `kwiva.config.ts` entry.
 *
 * @see defineConfig
 */
export interface KwivaConfig extends KwivaConfigOptions {
	/** Brand marking this as the Kwiva entry config. */
	readonly __kwivaConfig: true
}

/**
 * Define a config module (`defineConfig('<domain>', { defaults, env })`).
 *
 * @param domain - The domain key.
 * @param options - Defaults and env mapping.
 * @returns A `ConfigModule`.
 */
export function defineConfig<Defaults extends Record<string, unknown> = Record<string, unknown>>(
	domain: string,
	options?: ConfigModuleOptions<Defaults>,
): ConfigModule<Defaults>

/**
 * Define the `kwiva.config.ts` entry (`defineConfig({ load, deploy, ... })`).
 *
 * @param options - Entry configuration.
 * @returns A `KwivaConfig`.
 */
export function defineConfig(options: KwivaConfigOptions): KwivaConfig

/**
 * Implementation of both overloads.
 *
 * @param domainOrOptions - Either the domain string or the entry options.
 * @param maybeOptions - The module options when the first arg is a string.
 * @returns A `ConfigModule` or `KwivaConfig`.
 */
export function defineConfig(
	domainOrOptions: string | KwivaConfigOptions,
	maybeOptions?: ConfigModuleOptions,
): ConfigModule | KwivaConfig {
	if (typeof domainOrOptions === "string") {
		const options = maybeOptions ?? {}
		return {
			__kwivaConfigModule: true,
			domain: domainOrOptions,
			defaults: options.defaults ?? {},
			env: options.env ?? {},
		}
	}
	return { __kwivaConfig: true, ...domainOrOptions }
}

/**
 * Narrow a value to a `ConfigModule`.
 *
 * @param value - The candidate value.
 * @returns `true` when `value` is a config module.
 */
export function isConfigModule(value: unknown): value is ConfigModule {
	return (
		typeof value === "object" &&
		value !== null &&
		(value as { __kwivaConfigModule?: unknown }).__kwivaConfigModule === true
	)
}

/**
 * Narrow a value to a `KwivaConfig` entry.
 *
 * @param value - The candidate value.
 * @returns `true` when `value` is the entry config.
 */
export function isKwivaConfig(value: unknown): value is KwivaConfig {
	return (
		typeof value === "object" &&
		value !== null &&
		(value as { __kwivaConfig?: unknown }).__kwivaConfig === true
	)
}
