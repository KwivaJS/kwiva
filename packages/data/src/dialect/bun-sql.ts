// Vendored Bun.SQL dialect — the only file importing `{ SQL } from 'bun'`
// (ADR-0010). Production driver for real Postgres.
//
// Design follows the credited reference (`kysely-bun-sql`, MIT): `Driver`
// over `reserve()/release()` + `unsafe()` with `$1`-style bindings, the PG
// adapter/compiler/introspector reused from Kysely. Nested transactions ride
// Kysely core's savepoints (flat begin/commit/rollback here). Bun SQL
// returns rows with `command`/`count` extras for affected-row counts.

import { SQL } from "bun";
import {
  CompiledQuery,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type DatabaseConnection,
  type DatabaseIntrospector,
  type Dialect,
  type DialectAdapter,
  type Driver,
  type Kysely,
  type QueryCompiler,
  type QueryResult,
  type TransactionSettings,
} from "kysely";

export interface BunSqlDialectConfig {
  url?: string;
  client?: SQL;
  clientOptions?: Record<string, unknown>;
  onCreateConnection?: (connection: DatabaseConnection) => Promise<void> | void;
  closeOptions?: { timeout?: number };
}

class BunSqlConnection implements DatabaseConnection {
  constructor(private readonly client: Awaited<ReturnType<SQL["reserve"]>>) {}

  release(): void {
    this.client.release();
  }

  async executeQuery<R>(compiledQuery: CompiledQuery): Promise<QueryResult<R>> {
    const result = (await this.client.unsafe(compiledQuery.sql, [
      ...compiledQuery.parameters,
    ])) as Array<R> & {
      command?: string;
      count?: number;
    };
    const numAffectedRows =
      (compiledQuery.query.kind === "InsertQueryNode" ||
        compiledQuery.query.kind === "UpdateQueryNode" ||
        compiledQuery.query.kind === "DeleteQueryNode" ||
        compiledQuery.query.kind === "MergeQueryNode") &&
      result.count !== undefined
        ? BigInt(result.count)
        : undefined;
    return {
      rows: [...result],
      ...(numAffectedRows !== undefined ? { numAffectedRows } : {}),
    };
  }

  async *streamQuery<R>(
    compiledQuery: CompiledQuery
  ): AsyncIterableIterator<QueryResult<R>> {
    const { rows } = await this.executeQuery<R>(compiledQuery);
    for (const row of rows) yield { rows: [row] };
  }
}

class BunSqlDriver implements Driver {
  private client!: SQL;
  constructor(private readonly config: BunSqlDialectConfig) {}

  async init(): Promise<void> {
    if (this.config.client !== undefined) {
      this.client = this.config.client;
      return;
    }
    this.client =
      this.config.url !== undefined
        ? new SQL(this.config.url)
        : new SQL(
            (this.config.clientOptions ?? {}) as ConstructorParameters<
              typeof SQL
            >[0]
          );
  }

  async acquireConnection(): Promise<DatabaseConnection> {
    const reserved = await this.client.reserve();
    const connection = new BunSqlConnection(reserved);
    if (this.config.onCreateConnection !== undefined) {
      await this.config.onCreateConnection(connection);
    }
    return connection;
  }

  async beginTransaction(
    connection: DatabaseConnection,
    settings: TransactionSettings
  ): Promise<void> {
    const isolation =
      settings.isolationLevel !== undefined
        ? ` isolation level ${settings.isolationLevel}`
        : "";
    const mode =
      settings.accessMode !== undefined ? ` ${settings.accessMode}` : "";
    await connection.executeQuery(
      CompiledQuery.raw(`begin${isolation}${mode}`.trim())
    );
  }

  async commitTransaction(connection: DatabaseConnection): Promise<void> {
    await connection.executeQuery(CompiledQuery.raw("commit"));
  }

  async rollbackTransaction(connection: DatabaseConnection): Promise<void> {
    await connection.executeQuery(CompiledQuery.raw("rollback"));
  }

  async releaseConnection(connection: DatabaseConnection): Promise<void> {
    if (connection instanceof BunSqlConnection) connection.release();
  }

  async destroy(): Promise<void> {
    await this.client.close(this.config.closeOptions);
  }
}

/** A Kysely dialect over Bun.SQL (production Postgres). */
export function createBunSqlDialect(config: BunSqlDialectConfig = {}): Dialect {
  return {
    createAdapter: (): DialectAdapter => new PostgresAdapter(),
    createQueryCompiler: (): QueryCompiler => new PostgresQueryCompiler(),
    createIntrospector: (db: Kysely<unknown>): DatabaseIntrospector =>
      new PostgresIntrospector(db),
    createDriver: (): Driver => new BunSqlDriver(config),
  };
}
