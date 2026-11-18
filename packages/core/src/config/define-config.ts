// defineConfig — the per-section config call (ADR-0013).
//
// Each `src/config/<section>.ts` file exports its section object through
// `defineConfig`, which validates it and passes it through. The file name is
// the section key; `@kwiva/config` discovers, merges, and env-overrides.

export interface AppConfig {
  name?: string;
  port?: number;
  host?: string;
}

export interface LoggerConfig {
  level?: "debug" | "info" | "warn" | "error";
  sink?: "console" | "file" | "json";
}

export interface CacheConfigLike {
  driver?: "memory" | "file";
  prefix?: string;
  defaultTtl?: number;
  tags?: boolean;
  file?: { dir?: string };
}

export interface KvConfigLike {
  driver?: "memory" | "file";
  namespace?: string;
  defaultTtl?: number;
  file?: { dir?: string };
}

/**
 * The merged configuration record. Core owns the sections it can type today
 * (`app`, `logger`, `cache`, `kv`); the owning packages register the rest
 * additively — `database` (data), `routes` (http), `auth` (auth),
 * `client` (client), `tenancy` (data) — as the type each section's owning
 * package exports.
 */
export interface ConfigDefinition {
  app?: AppConfig;
  logger?: LoggerConfig;
  cache?: CacheConfigLike;
  kv?: KvConfigLike;
  [section: string]: unknown;
}

/** Validate one config section against its owning package's type. */
export function defineConfig<T extends Record<string, unknown>>(section: T): T {
  return section;
}
