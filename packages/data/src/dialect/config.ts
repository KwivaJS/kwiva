// Database + tenancy section types (owned by @kwivajs/data).
//
// `DatabaseConfig` is the `src/config/database.ts` section type;
// `TenancyConfig` is the `src/config/tenancy.ts` section type
// (10-database.md#tenancy).

export interface PoolConfig {
  max?: number;
  idleTimeout?: number;
  connectionTimeout?: number;
  maxLifetime?: number;
}

/** Bundled PGLite contrib extensions that can be registered at boot. */
export type PgliteExtension = "citext" | "btree_gist" | "pg_trgm";

/** How `enum()` columns are stored (default `"check"`). */
export type EnumStorage = "check" | "native";

export interface DatabaseConfig {
  driver: "pglite" | "postgres";
  /** PGLite file-persisted directory (omit for in-memory). */
  dataDir?: string;
  /** Postgres URL (or `DATABASE_URL` / `PG*` env when omitted). */
  url?: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
  pool?: PoolConfig;
  /**
   * `enum()` column storage. `"check"` (default) uses text + CHECK;
   * `"native"` opts into PostgreSQL enum types (additive-only).
   */
  enums?: EnumStorage;
  /**
   * PGLite only: contrib extensions to register (opt-in, default none).
   * A feature that needs an extension stays gated until it is registered.
   */
  extensions?: readonly PgliteExtension[];
}

export type TenancyMode =
  "domain" | "path" | "header" | "fixed" | "org" | "none";

export interface TenancyConfig {
  defaults: {
    mode: TenancyMode;
    tenantField: string;
    models: "*" | string[];
    cache: { scoped: boolean };
    storage: { scoped: boolean };
  };
}
