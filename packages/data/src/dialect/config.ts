// Database + tenancy section types (owned by @kwiva/data).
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
