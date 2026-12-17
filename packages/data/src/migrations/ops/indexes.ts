// Index operations — advanced access methods, partial/covering indexes, and
// `CONCURRENTLY` (which must run after the migration transaction commits).

import { KwivaError } from "@kwivajs/core";

import type { MigrationCapability } from "../capability";
import type { IndexSpec } from "../ddl/types";
import type { QueueEntry } from "../phases";
import type { OpBuildContext } from "./context";
import { exec, identList, quoteIdent, type Schema } from "./sql";
import type { AnyDb } from "../runner";

/** Options accepted by `db.createIndex(...)`. */
export interface IndexOptions {
  readonly name?: string;
  readonly unique?: boolean;
  /** Access method: btree (default), gin, brin, gist, hash, hnsw. */
  readonly using?: string;
  readonly where?: string;
  readonly include?: string[];
  readonly concurrently?: boolean;
  /** Operator class applied to every indexed column. */
  readonly opclass?: string;
}

/** Conventional index name for a table + columns + options. */
export function indexNameFor(
  table: string,
  columns: string[],
  options: IndexOptions = {}
): string {
  if (options.name !== undefined) return options.name;
  const kind = options.unique === true ? "uniq" : "idx";
  const method =
    options.using !== undefined && options.using !== "btree"
      ? `_${options.using}`
      : "";
  return `${table}_${columns.join("_")}_${kind}${method}`;
}

/** Capability needed by an index access method / operator class. */
export function indexCapability(
  options: IndexOptions
): MigrationCapability | undefined {
  const extensions: string[] = [];
  if (options.using === "hnsw" || options.using === "ivfflat")
    extensions.push("vector");
  if (options.opclass?.includes("trgm")) extensions.push("pg_trgm");
  if (options.opclass?.includes("vector_") && !extensions.includes("vector"))
    extensions.push("vector");
  if (extensions.length === 0) return undefined;
  return { minMajor: 9, extensions };
}

/** Render one `CREATE INDEX` statement. */
export function indexSql(
  table: string,
  columns: string[],
  options: IndexOptions,
  concurrently = false
): string {
  const unique = options.unique === true ? "unique " : "";
  const mode = concurrently ? "concurrently " : "";
  const method = options.using !== undefined ? ` using ${options.using}` : "";
  const targets = columns
    .map((column) =>
      options.opclass !== undefined
        ? `${quoteIdent(column)} ${options.opclass}`
        : quoteIdent(column)
    )
    .join(", ");
  const include =
    options.include !== undefined && options.include.length > 0
      ? ` include (${identList(options.include)})`
      : "";
  const where = options.where !== undefined ? ` where ${options.where}` : "";
  return `create ${unique}index ${mode}${quoteIdent(
    indexNameFor(table, columns, options)
  )} on ${quoteIdent(table)}${method} (${targets})${include}${where}`;
}

/** Apply an index declared on a table spec. */
export async function applyIndexSpec(
  schema: Schema,
  db: AnyDb,
  table: string,
  index: IndexSpec
): Promise<void> {
  // CONCURRENTLY cannot run inside the migration transaction; `createIndex`
  // routes those to the post-commit phase. Table-spec indexes are plain.
  const needsRaw =
    index.where !== undefined ||
    index.include !== undefined ||
    index.opclass !== undefined;
  if (needsRaw) {
    await exec(
      db,
      indexSql(table, index.columns, { ...index, concurrently: false }, false)
    );
    return;
  }
  let query = schema.createIndex(index.name);
  if (index.unique === true) query = query.unique();
  if (index.using !== undefined) query = query.using(index.using);
  await query.on(table).columns(index.columns).execute();
}

function indexQueueEntry(
  table: string,
  columns: string[],
  options: IndexOptions
): QueueEntry {
  const spec: IndexSpec = {
    name: indexNameFor(table, columns, options),
    columns: [...columns],
    ...(options.unique !== undefined ? { unique: options.unique } : {}),
    ...(options.where !== undefined ? { where: options.where } : {}),
    ...(options.include !== undefined ? { include: [...options.include] } : {}),
    ...(options.using !== undefined ? { using: options.using } : {}),
    ...(options.opclass !== undefined ? { opclass: options.opclass } : {}),
    concurrently: options.concurrently === true,
  };
  const label = `createIndex("${spec.name}")`;
  const requires = indexCapability(options);
  const needsRaw = spec.where !== undefined || spec.include !== undefined;
  if (needsRaw && spec.concurrently !== true) {
    throw new KwivaError(
      "MIGRATION",
      `${label}: partial/covering indexes need concurrently: true (or write an afterCommit op)`
    );
  }
  if (spec.concurrently === true) {
    const base = requires !== undefined ? { ...requires } : { minMajor: 9 };
    if (base.extensions === undefined) base.fallback = "plain-index";
    return {
      op: label,
      requires: base,
      run: (ctx) => exec(ctx.db, indexSql(table, columns, options, true)),
      fallback: (ctx) => exec(ctx.db, indexSql(table, columns, options, false)),
    };
  }
  return {
    op: label,
    ...(requires !== undefined ? { requires } : {}),
    run: async (ctx) => {
      let query = ctx.db.schema.createIndex(spec.name);
      if (spec.unique === true) query = query.unique();
      if (spec.using !== undefined) query = query.using(spec.using);
      await query.on(table).columns(spec.columns).execute();
    },
  };
}

/** Queue `createIndex` (auto-routes CONCURRENTLY to the post-commit phase). */
export function createIndex(
  ctx: OpBuildContext,
  table: string,
  columns: string[],
  options: IndexOptions = {}
): void {
  if (columns.length === 0)
    throw new KwivaError(
      "MIGRATION",
      "createIndex requires at least one column"
    );
  const entry = indexQueueEntry(table, columns, options);
  if (options.concurrently === true) ctx.postCommit.push(entry);
  else ctx.queue.push(entry);
}
