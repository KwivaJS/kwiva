// The database handle: connection, table sync, transactions, and the
// parameterized `raw` escape hatch. Drizzle is the hidden engine (ADR-0016).
// See docs/framework/data/01-database.md.

import { Database, type SQLQueryBindings } from "bun:sqlite"
import type { SQL } from "drizzle-orm"
import { drizzle, type SQLiteBunDatabase } from "drizzle-orm/bun-sqlite"
import type { ModelIR } from "@kwiva/schema"

import { createTableStatements, dropTableStatement } from "./drizzle-adapter.js"

/** Per-operation context threaded into model calls (tenancy/audit come from here). */
export interface QueryContext {
  /** Manually-supplied tenant id (B019 wires it to the request context). */
  tenantId?: string
  /** Session used for audit fields (auth lands in B018). */
  session?: { userId?: string } | undefined
}

type DrizzleDb = SQLiteBunDatabase

function normalizeUrl(url: string): string {
  if (url === "" || url === "sqlite://") return ":memory:"
  if (url.startsWith("sqlite://")) return url.slice("sqlite://".length)
  return url
}

/** A Kwiva database connection. App code never touches `bun:sqlite` or drizzle. */
export class KwivaDatabase {
  readonly sqlite: Database
  readonly drizzle: DrizzleDb
  private transactionDepth = 0

  constructor(url = ":memory:") {
    this.sqlite = new Database(normalizeUrl(url))
    this.sqlite.exec("PRAGMA foreign_keys = ON")
		this.drizzle = drizzle({ client: this.sqlite })
  }

  /** Run a DDL statement (or several, semicolon-separated). */
  exec(ddl: string): void {
    this.sqlite.run(ddl)
  }

  /** Execute a parameterized Drizzle fragment returning all rows. */
  allQuery<T = Record<string, unknown>>(fragment: SQL): T[] {
    return this.drizzle.all(fragment) as T[]
  }

  /** Execute a parameterized Drizzle fragment returning the first row. */
  getQuery<T = Record<string, unknown>>(fragment: SQL): T | undefined {
    return this.drizzle.get(fragment) as T | undefined
  }

  /** Execute a parameterized Drizzle write fragment. */
  runQuery(fragment: SQL): void {
    this.drizzle.run(fragment)
  }

  /** SQLite `last_insert_rowid()` for the current connection. */
  lastInsertId(): number {
    const row = this.sqlite.query("select last_insert_rowid() as id").get() as { id: number }
    return row.id
  }

  /** SQLite `changes()` — rows affected by the most recent write. */
  changes(): number {
    const row = this.sqlite.query("select changes() as c").get() as { c: number }
    return row.c
  }

  /** Create every model's table (and indexes). */
  sync(models: Iterable<{ ir: ModelIR }>): void {
    for (const model of models) {
      for (const statement of createTableStatements(model.ir)) this.exec(statement)
    }
  }

  /** Drop + recreate every model's table. */
  reset(models: Iterable<{ ir: ModelIR }>): void {
    for (const model of models) this.exec(dropTableStatement(model.ir))
    this.sync(models)
  }

  /**
   * Run `fn` inside a transaction. Nested calls use SAVEPOINTs instead of a
   * second `BEGIN`, so `db.transaction` composes (rollback-on-throw tested).
   */
  async transaction<T>(fn: (tx: KwivaDatabase) => Promise<T> | T): Promise<T> {
    const nested = this.transactionDepth > 0
    const savepoint = `kwiva_sp_${this.transactionDepth}`
    this.exec(nested ? `SAVEPOINT ${savepoint}` : "BEGIN")
    this.transactionDepth++
    try {
      const result = await fn(this)
      this.exec(nested ? `RELEASE ${savepoint}` : "COMMIT")
      return result
    } catch (error) {
      this.exec(nested ? `ROLLBACK TO ${savepoint}` : "ROLLBACK")
      throw error
    } finally {
      this.transactionDepth--
    }
  }

  /**
   * Parameterized escape hatch. Pass a plain string for static SQL, or use it
   * as a tagged template for values (`db.raw\`… where id = ${id}\``). Passing
   * parameters to the plain-string form is rejected, so user data can never be
   * string-interpolated into SQL.
   */
  raw<T = Record<string, unknown>>(query: string): T[]
  raw<T = Record<string, unknown>>(strings: TemplateStringsArray, ...params: unknown[]): T[]
  raw<T>(first: string | TemplateStringsArray, ...params: unknown[]): T[] {
    if (typeof first === "string") {
      if (params.length > 0) {
        throw new Error("db.raw: parameters require the tagged-template form (db.raw`…`)")
      }
      return this.sqlite.query(first).all() as T[]
    }
    let statement = ""
    for (let i = 0; i < first.length; i++) {
      statement += first[i]
      if (i < params.length) statement += "?"
    }
    return this.sqlite.query(statement).all(...(params as SQLQueryBindings[])) as T[]
  }

  close(): void {
    this.sqlite.close()
  }
}

/** The default connection used by models. B012 wires the real URL from config;
 * M1 defaults to in-memory so tests are isolated and fast. */
export const db = new KwivaDatabase(":memory:")

/** Create an additional connection (used by tests/harnesses). */
export function createDatabase(url = ":memory:"): KwivaDatabase {
  return new KwivaDatabase(url)
}
