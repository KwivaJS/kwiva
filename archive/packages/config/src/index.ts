/**
 * @module config
 *
 * `@kwiva/config` — `defineConfig` (module + entry overloads), the config-folder
 * loader, typed `config(...)` / `env(...)` readers, and boot-time env validation.
 *
 * See docs/framework/application/03-configuration.md and
 * docs/framework/application/04-environment.md (ADR-0012, ADR-0020).
 */

export {
	defineConfig,
	isConfigModule,
	isKwivaConfig,
	type ConfigModule,
	type ConfigEnvMap,
	type ConfigModuleOptions,
	type KwivaConfig,
	type KwivaConfigOptions,
} from "./define-config.js"

export {
	type CacheRouteRule,
	type CorsRouteRule,
	type RateLimitRouteRule,
	type RouteRules,
	type RouteRulesMap,
} from "@kwiva/core"

export {
	registerConfigModule,
	getConfigModules,
	getConfigModule,
	resetConfigRegistry,
	type RegisteredConfigModule,
} from "./registry.js"

export {
	config,
	resolveConfig,
	env,
	declaredEnv,
	missingEnv,
	formatMissingEnv,
	assertEnv,
	type DeclaredEnvVar,
	type MissingEnvVar,
} from "./read.js"

export {
	loadConfig,
	loadConfigFolder,
	loadKwivaConfig,
	bootConfig,
	type LoadedConfig,
} from "./loader.js"
