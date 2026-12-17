// Kysely adapter — the only file importing Kysely primitives (ADR-0010).
//
// Owns adapter selection, the ambient instance, error mapping to Kwiva error
// codes, and the `db` lifecycle. Driver construction lives in `pglite.ts`
// (dev/test) and `bun-sql.ts` (production); both are Kysely dialects.

import { Kysely } from "kysely";

import {
  ConflictError,
  currentContext,
  KwivaError,
  ValidationError,
} from "@kwivajs/core";

import { createBunSqlDialect, type BunSqlDialectConfig } from "./bun-sql";
import type { DatabaseConfig } from "./config";
import {
  createPgliteDialectFor,
  createPgliteInstance,
  type PGlite,
} from "./pglite";

/**
 * PostgreSQL SQLSTATE from a driver error. Bun's `PostgresError` puts it in
 * `errno` (`23502`), PGlite/kysely put it in `code` (`"23502"`), some drivers
 * use `sqlState`. Kwiva error codes (VALIDATION, CONFLICT, …) never match the
 * five-character SQLSTATE shape.
 */
export function pgErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const record = error as {
    code?: unknown;
    sqlState?: unknown;
    errno?: unknown;
    data?: { code?: unknown };
  };
  const candidates = [
    record.code,
    record.sqlState,
    record.errno,
    record.data?.code,
  ];
  for (const candidate of candidates) {
    const text = typeof candidate === "number" ? String(candidate) : candidate;
    if (typeof text === "string" && /^[0-9A-Z]{5}$/.test(text)) return text;
  }
  return undefined;
}

/** Map a driver error to a Kwiva error (Postgres codes both dialects emit). */
export function mapDbError(error: unknown): KwivaError {
  const code = pgErrorCode(error);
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
  if (code === "23514")
    return new ValidationError("Check constraint violated", { cause: error });
  if (code === "23P01")
    return new ConflictError("Exclusion constraint violated", {
      cause: error,
    });
  if (code === "40P01")
    return new ConflictError("Deadlock detected — retry the transaction", {
      cause: error,
    });
  if (code === "40001")
    return new ConflictError("Serialization failure — retry the transaction", {
      cause: error,
    });
  if (code === "25P02")
    return new KwivaError(
      "INTERNAL",
      "Transaction is aborted — roll back or roll back to a savepoint before continuing",
      { cause: error }
    );
  if (code === "57014")
    return new KwivaError("INTERNAL", "Query cancelled or timed out", {
      cause: error,
    });
  if (typeof code === "string" && code.startsWith("08"))
    return new KwivaError("INTERNAL", "Database connection error", {
      cause: error,
    });
  if (error instanceof KwivaError) return error;
  return new KwivaError("INTERNAL", "Database error", { cause: error });
}

/** Build a Kysely instance for a resolved config (no ambient state). */
export function createKysely(
  config: DatabaseConfig
): Kysely<Record<string, Record<string, unknown>>> {
  return createDatabase(config).kysely;
}

const DATABASE_HANDLE = Symbol.for("kwiva.databaseHandle");

/**
 * App-owned database: one Kysely instance, the embedded PGlite instance when
 * the driver is PGlite, and the single `destroy()` that closes both.
 */
export interface DatabaseHandle {
  readonly [DATABASE_HANDLE]: true;
  readonly config: DatabaseConfig;
  readonly kysely: Kysely<Record<string, Record<string, unknown>>>;
  readonly pglite?: PGlite;
  destroy(): Promise<void>;
}

function isDatabaseHandle(value: unknown): value is DatabaseHandle {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as Record<symbol, unknown>)[DATABASE_HANDLE] === true
  );
}

/** Validate the config and build an app-owned database handle. */
export function createDatabase(config: DatabaseConfig): DatabaseHandle {
  if (config.driver !== "postgres" && config.driver !== "pglite") {
    throw new KwivaError(
      "VALIDATION",
      `unknown database driver "${String(config.driver)}" — expected "pglite" or "postgres"`
    );
  }
  if (config.driver === "postgres") {
    const kysely = new Kysely<Record<string, Record<string, unknown>>>({
      dialect: createBunSqlDialect(toBunSqlConfig(config)),
    });
    return {
      [DATABASE_HANDLE]: true,
      config,
      kysely,
      destroy: () => kysely.destroy(),
    };
  }
  const pglite = createPgliteInstance(config.dataDir, config.extensions);
  const kysely = new Kysely<Record<string, Record<string, unknown>>>({
    dialect: createPgliteDialectFor(pglite),
  });
  return {
    [DATABASE_HANDLE]: true,
    config,
    kysely,
    pglite,
    destroy: () => kysely.destroy(),
  };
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
    ...(pool.connectionTimeout !== undefined
      ? { connectionTimeout: pool.connectionTimeout }
      : {}),
    ...(pool.maxLifetime !== undefined
      ? { maxLifetime: pool.maxLifetime }
      : {}),
  };
}

let ambientHandle: DatabaseHandle | undefined;
let ambientConfig: DatabaseConfig | undefined;

/**
 * Install a handle as the process-wide fallback. Prefer an app-owned handle on
 * `AppContext.database`; this shim remains for CLI commands, seeds and tests
 * that run outside a kernel scope. The previous handle is closed, never leaked.
 */
export function installDatabase(handle: DatabaseHandle): void {
  const previous = ambientHandle;
  ambientHandle = handle;
  ambientConfig = handle.config;
  if (previous !== undefined && previous !== handle) {
    void previous.destroy().catch(() => undefined);
  }
}

/** Legacy process-wide database shim (see `installDatabase`). */
export function configureDatabase(config: DatabaseConfig): void {
  installDatabase(createDatabase(config));
}

/** The active database config, when booted through `configureDatabase`. */
export function getDatabaseConfig(): DatabaseConfig | undefined {
  return ambientConfig;
}

/** The app-owned handle from the current context, else the ambient shim. */
export function getDatabaseHandle(): DatabaseHandle | undefined {
  const scoped = currentContext()?.database;
  if (isDatabaseHandle(scoped)) return scoped;
  return ambientHandle;
}

/**
 * The active Kysely instance. Prefers the app-owned handle from the current
 * `@kwivajs/core` context scope; falls back to the process-wide shim for CLI
 * commands, seeds and tests that boot without a kernel.
 */
export function getKysely(): Kysely<Record<string, Record<string, unknown>>> {
  const scoped = currentContext()?.database;
  if (scoped !== undefined) {
    return isDatabaseHandle(scoped)
      ? scoped.kysely
      : (scoped as unknown as Kysely<Record<string, Record<string, unknown>>>);
  }
  if (ambientHandle === undefined)
    throw new KwivaError(
      "INTERNAL",
      "Database is not configured — call configureDatabase() first"
    );
  return ambientHandle.kysely;
}

/** The embedded PGlite instance of the active database, when there is one. */
export function getPglite(): PGlite | undefined {
  return getDatabaseHandle()?.pglite;
}

/** Shut the ambient database down (process exit, tests). */
export async function closeDatabase(): Promise<void> {
  const handle = ambientHandle;
  ambientHandle = undefined;
  ambientConfig = undefined;
  if (handle !== undefined) await handle.destroy();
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
