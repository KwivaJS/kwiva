// Migration op phases — transactional schema vs post-commit execution.
//
// PostgreSQL refuses some operations inside a transaction block
// (`CREATE INDEX CONCURRENTLY`, `REFRESH MATERIALIZED VIEW CONCURRENTLY`,
// `VACUUM`, `ANALYZE`). Those run after the migration's transaction commits,
// in queue order. A failed post-commit op cannot roll back committed DDL —
// the error names the migration and says so.

import { KwivaError } from "@kwivajs/core";

import type { MigrationCapability } from "./capability";
import type { EngineInfo } from "./capability";
import { requireCapability } from "./capability";

/** When an op runs relative to the migration transaction. */
export type MigrationPhase = "schema" | "afterCommit";

/** Everything an op needs to execute. */
export interface OpContext {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly db: any;
  readonly engine?: EngineInfo;
}

/** A first-class migration operation. */
export interface MigrationOp {
  readonly phase: MigrationPhase;
  readonly requires?: MigrationCapability;
  readonly up: (ctx: OpContext) => Promise<void>;
  readonly down?: (ctx: OpContext) => Promise<void>;
  /** Runs when capability resolves to `"fallback"`. */
  readonly fallback?: (ctx: OpContext) => Promise<void>;
}

/** A queued unit of work plus its capability gate. */
export interface QueueEntry {
  /** Human label used in capability errors. */
  readonly op?: string;
  readonly requires?: MigrationCapability;
  /** Runs when the capability resolves to `"fallback"`. */
  readonly fallback?: (ctx: OpContext) => Promise<unknown>;
  readonly run: (ctx: OpContext) => Promise<unknown>;
}

/** Execute one queued entry, honouring its capability gate. */
export async function runEntry(
  entry: QueueEntry,
  ctx: OpContext
): Promise<void> {
  if (entry.requires !== undefined && ctx.engine !== undefined) {
    const decision = requireCapability(
      ctx.engine,
      entry.requires,
      entry.op ?? "migration op"
    );
    if (decision === "skip") return;
    if (decision === "fallback") {
      if (entry.fallback === undefined) {
        throw new KwivaError(
          "CAPABILITY",
          `${entry.op ?? "migration op"} needs a fallback but none was provided`
        );
      }
      await entry.fallback(ctx);
      return;
    }
  }
  await entry.run(ctx);
}

/** Wrap a post-commit failure: the DDL transaction is already committed. */
export function postCommitFailure(name: string, error: unknown): KwivaError {
  const detail = error instanceof Error ? error.message : String(error);
  return new KwivaError(
    "MIGRATION",
    `migration "${name}" is already recorded as applied; a post-commit op failed: ${detail}`,
    { cause: error }
  );
}

/** Split a queue into the two phases, preserving order. */
export function partitionPhases(ops: ReadonlyArray<MigrationOp>): {
  schema: MigrationOp[];
  afterCommit: MigrationOp[];
} {
  const schema: MigrationOp[] = [];
  const afterCommit: MigrationOp[] = [];
  for (const op of ops)
    (op.phase === "afterCommit" ? afterCommit : schema).push(op);
  return { schema, afterCommit };
}
