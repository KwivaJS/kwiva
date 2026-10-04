// Typed config + env readers. `config('<domain>.<key>...')` resolves the
// folder default with the env override applied; `env('<VAR>')` reads and
// validates a declared environment variable. See application/03, application/04.

import { getConfigModules, getConfigModule } from "./registry.js"

/** An environment variable declared by a config module. */
export interface DeclaredEnvVar {
	/** The environment variable name. */
	name: string
	/** The declaring config source file. */
	source: string
	/** The config domain that declared it. */
	domain: string
}

/** A required environment variable that is missing at boot. */
export interface MissingEnvVar {
	/** The environment variable name. */
	name: string
	/** The declaring config source file. */
	source: string
}

function getPath(root: unknown, segments: string[]): unknown {
	let current: unknown = root
	for (const segment of segments) {
		if (current === null || typeof current !== "object") return undefined
		current = (current as Record<string, unknown>)[segment]
	}
	return current
}

/**
 * Read a config value by dotted path (`config('database.url')`).
 *
 * Resolution: the module's default value, overridden by the module's declared
 * env var when present. Inline `defineX` overrides are applied by
 * `resolveConfig` at the construct, not by this global reader.
 *
 * @typeParam T - The expected value type (unchecked at runtime).
 * @param path - The dotted config path, starting with the domain.
 * @returns The resolved value, or `undefined` when unregistered.
 */
export function config<T = unknown>(path: string): T {
	const [domain, ...rest] = path.split(".")
	if (domain === undefined) return undefined as T
	const registered = getConfigModule(domain)
	if (registered === undefined) return undefined as T

	// Env override applies to the first key within the domain.
	const envVar = rest.length > 0 ? registered.module.env[rest[0] as string] : undefined
	if (envVar !== undefined) {
		const raw = process.env[envVar]
		if (raw !== undefined) return raw as T
	}
	return getPath(registered.module.defaults, rest) as T
}

/**
 * Resolve a config value with an inline override, applying the documented
 * precedence: default → inline → env (env wins at runtime).
 *
 * @typeParam T - The value type.
 * @param domain - The config domain.
 * @param key - The key within the domain (supports dotted paths).
 * @param inline - The inline `defineX` option, when provided.
 * @returns The winning value.
 */
export function resolveConfig<T = unknown>(domain: string, key: string, inline?: T): T | undefined {
	const registered = getConfigModule(domain)
	const segments = key.split(".")
	let value = registered === undefined ? undefined : getPath(registered.module.defaults, segments)
	if (inline !== undefined) value = inline
	const topKey = segments[0]
	if (registered !== undefined && topKey !== undefined) {
		const envVar = registered.module.env[topKey]
		if (envVar !== undefined && process.env[envVar] !== undefined) value = process.env[envVar]
	}
	return value as T | undefined
}

/**
 * Every env var declared across all registered config modules.
 *
 * @returns The declared vars, in registration order.
 */
export function declaredEnv(): DeclaredEnvVar[] {
	const vars: DeclaredEnvVar[] = []
	for (const { module, source } of getConfigModules().values()) {
		for (const name of Object.values(module.env)) {
			vars.push({ name, source, domain: module.domain })
		}
	}
	return vars
}

/**
 * Declared env vars that are missing from `process.env`.
 *
 * @returns The missing vars (empty when none).
 */
export function missingEnv(): MissingEnvVar[] {
	const seen = new Set<string>()
	const missing: MissingEnvVar[] = []
	for (const declared of declaredEnv()) {
		if (seen.has(declared.name)) continue
		seen.add(declared.name)
		const value = process.env[declared.name]
		if (value === undefined || value === "") missing.push({ name: declared.name, source: declared.source })
	}
	return missing
}

/**
 * Read a declared environment variable.
 *
 * Throws when the var was never declared by a config module (the runtime
 * counterpart of the compile-time ambient error), or when it is missing.
 *
 * @param name - The environment variable name.
 * @returns The value.
 */
export function env(name: string): string {
	const declared = declaredEnv().find((entry) => entry.name === name)
	if (declared === undefined) {
		throw new Error(`env("${name}") is not declared by any src/config module`)
	}
	const value = process.env[name]
	if (value === undefined || value === "") {
		throw new Error(`missing required environment variable ${name} (declared in ${declared.source})`)
	}
	return value
}

/**
 * Render the documented missing-env-var table.
 *
 * ```
 * ✗ Missing required environment variables:
 *     DATABASE_URL   (declared in src/config/database.ts)
 * ```
 *
 * @param missing - The missing entries.
 * @returns The formatted message.
 */
export function formatMissingEnv(missing: MissingEnvVar[]): string {
	const lines = ["✗ Missing required environment variables:"]
	for (const entry of missing) lines.push(`    ${entry.name}   (declared in ${entry.source})`)
	return lines.join("\n")
}

/**
 * Throw the documented missing-env table when any declared var is absent.
 *
 * @param missing - The entries (defaults to `missingEnv()`).
 */
export function assertEnv(missing: MissingEnvVar[] = missingEnv()): void {
	if (missing.length > 0) throw new Error(formatMissingEnv(missing))
}
