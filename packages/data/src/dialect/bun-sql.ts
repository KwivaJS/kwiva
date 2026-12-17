// Vendored Bun.SQL dialect — the only file importing `{ SQL } from 'bun'`
// (ADR-0010). Production driver for real Postgres.
//
// Design follows the credited reference (`kysely-bun-sql`, MIT): `Driver`
// over `reserve()/release()` + `unsafe()` with `$1`-style bindings, the PG
// adapter/compiler/introspector reused from Kysely. Nested transactions ride
// Kysely core's savepoints; the driver implements the savepoint commands and
// reports the real COMMIT outcome so an aborted transaction can never be
// mistaken for a committed one. Bun SQL returns rows with `command`/`count`
// extras for affected-row counts.

import { SQL } from "bun";
import {
  AbortedTransactionError,
  CompiledQuery,
  IdentifierNode,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  RawNode,
  createQueryId,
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
  /** Take ownership of an injected client (closed on destroy). Default false. */
  ownsClient?: boolean;
  clientOptions?: Record<string, unknown>;
  onCreateConnection?: (connection: DatabaseConnection) => Promise<void> | void;
  closeOptions?: { timeout?: number };
}

/** Quote a savepoint identifier for the raw savepoint commands. */
function savepointCommand(command: string, name: string): RawNode {
  return RawNode.create([`${command} `, ""], [IdentifierNode.create(name)]);
}

interface CommandRow {
  command?: string;
}

interface ActiveQuery {
  query: { cancel(): void };
  settled: Promise<void>;
  cancelRequested: boolean;
}

class BunSqlConnection implements DatabaseConnection {
  #active: ActiveQuery | undefined;

  constructor(private readonly client: Awaited<ReturnType<SQL["reserve"]>>) {}

  async release(): Promise<void> {
    await this.#active?.settled;
    await this.client.release();
  }

  /** Ask Bun to cancel the running query and wait for it to settle. */
  async cancelQuery(): Promise<void> {
    const active = this.#active;
    if (active === undefined) return;
    if (!active.cancelRequested) {
      active.cancelRequested = true;
      active.query.cancel();
    }
    // cancel() is only a request; the reservation must not be released early.
    await active.settled;
  }

  async executeQuery<R>(compiledQuery: CompiledQuery): Promise<QueryResult<R>> {
    const query = this.client.unsafe(compiledQuery.sql, [
      ...compiledQuery.parameters,
    ]);
    let settle!: () => void;
    const active: ActiveQuery = {
      query,
      settled: new Promise<void>((resolve) => {
        settle = resolve;
      }),
      cancelRequested: false,
    };
    this.#active = active;
    try {
      const result = (await query) as Array<R> & {
        command?: string;
        count?: number;
        affectedRows?: number;
      };
      // Transaction control reports the real outcome: PostgreSQL answers
      // COMMIT with a ROLLBACK tag when an earlier statement error aborted the
      // transaction. Kysely's commit() inspects this row.
      if (result.command === "COMMIT" || result.command === "ROLLBACK") {
        return { rows: [{ command: result.command } as R] };
      }
      const numAffectedRows =
        (compiledQuery.query.kind === "InsertQueryNode" ||
          compiledQuery.query.kind === "UpdateQueryNode" ||
          compiledQuery.query.kind === "DeleteQueryNode" ||
          compiledQuery.query.kind === "MergeQueryNode") &&
        (result.affectedRows ?? result.count) !== undefined
          ? BigInt((result.affectedRows ?? result.count) as number)
          : undefined;
      return {
        rows: result,
        ...(numAffectedRows !== undefined ? { numAffectedRows } : {}),
      };
    } finally {
      this.#active = undefined;
      settle();
    }
  }

  // No cursor API is available in Bun SQL 1.4: this still materializes the
  // result, but yields it in chunkSize batches so consumers don't pay one
  // async boundary per row. `cursor()` on the ORM pages at the SQL level.
  async *streamQuery<R>(
    compiledQuery: CompiledQuery,
    chunkSize = 100
  ): AsyncIterableIterator<QueryResult<R>> {
    const { rows } = await this.executeQuery<R>(compiledQuery);
    const size = chunkSize > 0 ? chunkSize : 100;
    for (let i = 0; i < rows.length; i += size) {
      yield { rows: rows.slice(i, i + size) };
    }
  }
}

class BunSqlDriver implements Driver {
  private client!: SQL;
  private ownsClient = false;
  /** Backend PID → last seen time; `onCreateConnection` runs once per real connection. */
  readonly #initializedPids = new Map<number, number>();
  readonly #connectionTtlMs: number;

  constructor(private readonly config: BunSqlDialectConfig) {
    const maxLifetime = config.clientOptions?.["maxLifetime"];
    this.#connectionTtlMs =
      typeof maxLifetime === "number" ? maxLifetime * 1000 : 3600 * 1000;
  }

  async init(): Promise<void> {
    if (this.config.client !== undefined) {
      this.client = this.config.client;
      this.ownsClient = this.config.ownsClient ?? false;
      return;
    }
    this.ownsClient = true;
    const options = (this.config.clientOptions ?? {}) as object;
    this.client =
      this.config.url !== undefined
        ? new SQL({ url: this.config.url, ...options })
        : new SQL(options as ConstructorParameters<typeof SQL>[0]);
  }

  async acquireConnection(): Promise<DatabaseConnection> {
    const reserved = await this.client.reserve();
    const connection = new BunSqlConnection(reserved);
    if (this.config.onCreateConnection !== undefined) {
      // Bun's pool hands out reservations, not connection identities. Ask the
      // server for its backend PID so session setup runs once per connection.
      const result = (await reserved.unsafe(
        "select pg_backend_pid() as pid"
      )) as Array<{ pid?: unknown }>;
      const pid = Number(result[0]?.pid);
      if (!Number.isFinite(pid)) {
        throw new Error(
          "could not read pg_backend_pid() for onCreateConnection"
        );
      }
      const now = Date.now();
      const seen = this.#initializedPids.get(pid);
      if (seen === undefined || now - seen > this.#connectionTtlMs) {
        await this.config.onCreateConnection(connection);
      }
      this.#initializedPids.set(pid, now);
      if (this.#initializedPids.size > 128) {
        for (const [tracked, at] of this.#initializedPids) {
          if (now - at > this.#connectionTtlMs)
            this.#initializedPids.delete(tracked);
        }
      }
    }
    return connection;
  }

  async beginTransaction(
    connection: DatabaseConnection,
    settings: TransactionSettings
  ): Promise<void> {
    let command = "begin";
    if (
      settings.isolationLevel !== undefined ||
      settings.accessMode !== undefined
    ) {
      command = "start transaction";
      if (settings.isolationLevel !== undefined) {
        command += ` isolation level ${settings.isolationLevel}`;
      }
      if (settings.accessMode !== undefined) {
        command += ` ${settings.accessMode}`;
      }
    }
    await connection.executeQuery(CompiledQuery.raw(command));
  }

  async commitTransaction(connection: DatabaseConnection): Promise<void> {
    const { rows } = await connection.executeQuery<CommandRow>(
      CompiledQuery.raw("commit")
    );
    if (rows[0]?.command === "ROLLBACK") {
      throw new AbortedTransactionError();
    }
  }

  async rollbackTransaction(connection: DatabaseConnection): Promise<void> {
    await connection.executeQuery(CompiledQuery.raw("rollback"));
  }

  async savepoint(
    connection: DatabaseConnection,
    savepointName: string,
    compileQuery: QueryCompiler["compileQuery"]
  ): Promise<void> {
    await connection.executeQuery(
      compileQuery(
        savepointCommand("savepoint", savepointName),
        createQueryId()
      )
    );
  }

  async rollbackToSavepoint(
    connection: DatabaseConnection,
    savepointName: string,
    compileQuery: QueryCompiler["compileQuery"]
  ): Promise<void> {
    await connection.executeQuery(
      compileQuery(
        savepointCommand("rollback to", savepointName),
        createQueryId()
      )
    );
  }

  async releaseSavepoint(
    connection: DatabaseConnection,
    savepointName: string,
    compileQuery: QueryCompiler["compileQuery"]
  ): Promise<void> {
    await connection.executeQuery(
      compileQuery(savepointCommand("release", savepointName), createQueryId())
    );
  }

  async releaseConnection(connection: DatabaseConnection): Promise<void> {
    if (connection instanceof BunSqlConnection) await connection.release();
  }

  async destroy(): Promise<void> {
    // A caller-injected client is caller-owned unless `ownsClient` says otherwise.
    if (this.ownsClient) await this.client.close(this.config.closeOptions);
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
