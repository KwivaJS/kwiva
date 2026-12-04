// Kysely adapter — the only file importing Kysely primitives (ADR-0010).
//
// Owns adapter selection, the ambient instance, error mapping to Kwiva error
// codes, and the `db` lifecycle. Driver construction lives in `pglite.ts`
// (dev/test) and `bun-sql.ts` (production); both are Kysely dialects.

import { Kysely, type Dialect } from "kysely";

import {
  ConflictError,
  currentContext,
  KwivaError,
  ValidationError,
} from "@kwiva/core";

import { createBunSqlDialect, type BunSqlDialectConfig } from "./bun-sql";
import type { DatabaseConfig } from "./config";
import { createPgliteDialect } from "./pglite";

/** Map a driver error to a Kwiva error (Postgres codes both dialects emit). */
export function mapDbError(error: unknown): KwivaError {
  const code =
    typeof error === "object" && error !== null
      ? ((error as { code?: unknown }).code ??
        (error as { data?: { code?: unknown } }).data?.code)
      : undefined;
  if (code === "23505")
    return new ConflictError("Unique constraint violated", { cause: error });
  if (code === "23503")
    return new ConflictError("Foreign key constraint violated", {
      cause: error,
    });
  if (code === "23502")
    return new ValidationError("Not-null constraint violated", {
      cause: error,
    });
  if (error instanceof KwivaError) return error;
  return new KwivaError("INTERNAL", "Database error", { cause: error });
}

/** Build a Kysely instance for a resolved config (no ambient state). */
export function createKysely(
  config: DatabaseConfig
): Kysely<Record<string, Record<string, unknown>>> {
  const dialect: Dialect =
    config.driver === "postgres"
      ? createBunSqlDialect(toBunSqlConfig(config))
      : createPgliteDialect(config.dataDir, config.extensions);
  return new Kysely<Record<string, Record<string, unknown>>>({
    dialect,
  });
}

function toBunSqlConfig(config: DatabaseConfig): BunSqlDialectConfig {
  if (config.url !== undefined)
    return { url: config.url, clientOptions: poolOptions(config) };
  const { host, port, database, username, password } = config;
  if (host !== undefined || database !== undefined) {
    return {
      clientOptions: {
        hostname: host,
        port,
        database,
        username,
        password,
        ...poolOptions(config),
      },
    };
  }
  return { clientOptions: poolOptions(config) };
}

function poolOptions(
  config: DatabaseConfig
): BunSqlDialectConfig["clientOptions"] {
  const pool = config.pool ?? {};
  return {
    ...(pool.max !== undefined ? { max: pool.max } : {}),
    ...(pool.idleTimeout !== undefined
      ? { idleTimeout: pool.idleTimeout }
      : {}),
    ...(pool.maxLifetime !== undefined
      ? { maxLifetime: pool.maxLifetime }
      : {}),
  };
}

let ambient: Kysely<Record<string, Record<string, unknown>>> | undefined;
let ambientConfig: DatabaseConfig | undefined;

/**
 * Legacy process-wide database shim. Prefer an app-owned handle on
 * `AppContext.database` via `bootAppFromRoot`; this remains for CLI commands,
 * seeds and tests that run outside a kernel scope.
 */
export function configureDatabase(config: DatabaseConfig): void {
  ambientConfig = config;
  ambient = createKysely(config);
}

/** The active database config, when booted through `configureDatabase`. */
export function getDatabaseConfig(): DatabaseConfig | undefined {
  return ambientConfig;
}

/**
 * The active Kysely instance. Prefers the app-owned handle from the current
 * `@kwiva/core` context scope; falls back to the legacy process-wide shim for
 * CLI commands, seeds and tests that boot without a kernel.
 */
export function getKysely(): Kysely<Record<string, Record<string, unknown>>> {
  const scoped = currentContext()?.database;
  if (scoped !== undefined) {
    return scoped as unknown as Kysely<Record<string, Record<string, unknown>>>;
  }
  if (ambient === undefined)
    throw new KwivaError(
      "INTERNAL",
      "Database is not configured — call configureDatabase() first"
    );
  return ambient;
}

/** Shut the ambient database down (process exit, tests). */
export async function closeDatabase(): Promise<void> {
  if (ambient !== undefined) {
    await ambient.destroy();
    ambient = undefined;
  }
  ambientConfig = undefined;
}

// Internal funnel: the only re-export of Kysely pieces other package files
// may use (migrations/ cannot import 'kysely' directly per the seal gate;
// query/*.ts may import Kysely *types* directly). Never re-exported from
// the package index (coding-standard rule 3).
export { PostgresIntrospector, sql } from "kysely";
export type {
  Kysely as KyselyInstance,
  SchemaModule,
  CreateTableBuilder,
  ColumnDefinitionBuilder,
  SelectQueryBuilder,
  InsertQueryBuilder,
  UpdateQueryBuilder,
  DeleteQueryBuilder,
  Transaction,
} from "kysely";
