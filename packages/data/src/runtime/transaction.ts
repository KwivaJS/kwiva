// Ambient database access + transaction scope.
//
// Ambient instance is configured once at boot (`configureDatabase`); tests
// use isolated instances via `createKysely` + `configureDatabase` per file.
// Nested `transaction()` calls reuse the ambient transaction through
// AsyncLocalStorage — Kysely turns the inner call into a savepoint
// (10-database.md: "nested environments reuse the ambient transaction").

import { AsyncLocalStorage } from "node:async_hooks";

import type { Kysely } from "kysely";

import {
  createLogger,
  currentTransaction,
  currentTransactionId,
  flushTransactionCommit,
  flushTransactionRollback,
  KwivaError,
  runInTransaction,
} from "@kwiva/core";

import { getKysely, mapDbError } from "../dialect/kysely";
import { errorCodeOf } from "../query/state";

type AnyDb = Kysely<Record<string, Record<string, unknown>>>;
type Scope = NonNullable<ReturnType<typeof currentTransaction>>;
type FlushError = (error: unknown, phase: "commit" | "rollback") => void;

const ambientTx = new AsyncLocalStorage<AnyDb>();

const logFlushError: FlushError = (error, phase) => {
  createLogger().error(`transaction ${phase} hook failed`, {
    error: error instanceof Error ? error.message : String(error),
  });
};

/** The ambient database — the ambient transaction when inside one. */
export function getDb(): AnyDb {
  return ambientTx.getStore() ?? getKysely();
}

/**
 * Run `fn` in a transaction. Nested calls reuse the ambient transaction
 * (Kysely turns the inner call into a savepoint), so service methods compose
 * safely. Kysely transactions are builder-style (`.transaction().execute`).
 *
 * The outermost call establishes the ambient transaction scope
 * (`@kwiva/core`): `onTransactionCommit` callbacks (e.g. `afterCommit`
 * dispatches) flush after the driver commits, rollback callbacks on throw.
 * A savepoint gets its own scope: callbacks registered inside it are adopted
 * by the parent on success and flushed on rollback, so a rolled-back
 * savepoint can never leak callbacks into the outer commit.
 */
export async function transaction<R>(fn: () => Promise<R>): Promise<R> {
  try {
    const existing = ambientTx.getStore();
    if (existing !== undefined) return await inSavepoint(existing, fn);
    // A core scope without an ambient db transaction: join the outer scope
    // instead of opening an independent base transaction that would commit
    // even when the outer one rolls back.
    if (currentTransactionId() !== undefined) return await fn();
    return await inRoot(fn);
  } catch (error) {
    throw normalizeDbError(error);
  }
}

async function inRoot<R>(fn: () => Promise<R>): Promise<R> {
  return runInTransaction(crypto.randomUUID(), async () => {
    const trx = await getKysely().startTransaction().execute();
    try {
      const result = await ambientTx.run(trx as AnyDb, fn);
      await trx.commit().execute();
      await flushTransactionCommit(logFlushError);
      return result;
    } catch (error) {
      await trx
        .rollback()
        .execute()
        .catch(() => undefined);
      await flushTransactionRollback(logFlushError);
      throw error;
    }
  });
}

/** The savepoint surface Kysely exposes on a controlled transaction. */
interface SavepointTx {
  savepoint(name: string): { execute(): Promise<SavepointTx> };
  releaseSavepoint(name: string): { execute(): Promise<unknown> };
  rollbackToSavepoint(name: string): { execute(): Promise<unknown> };
}

async function inSavepoint<R>(db: AnyDb, fn: () => Promise<R>): Promise<R> {
  const parent = currentTransaction();
  const name = `kwiva_sp_${crypto.randomUUID().replaceAll("-", "")}`;
  const savepoint = await (db as unknown as SavepointTx)
    .savepoint(name)
    .execute();
  return runInTransaction(crypto.randomUUID(), async () => {
    try {
      const result = await ambientTx.run(savepoint as unknown as AnyDb, fn);
      await savepoint.releaseSavepoint(name).execute();
      if (parent !== undefined) adopt(parent);
      else await flushTransactionCommit(logFlushError);
      return result;
    } catch (error) {
      await savepoint
        .rollbackToSavepoint(name)
        .execute()
        .catch(() => undefined);
      await savepoint
        .releaseSavepoint(name)
        .execute()
        .catch(() => undefined);
      await flushTransactionRollback(logFlushError);
      throw error;
    }
  });
}

/** Move a committed savepoint's callbacks into the parent scope. */
function adopt(parent: Scope): void {
  const nested = currentTransaction();
  if (nested === undefined || nested === parent) return;
  parent.commits.push(...nested.commits);
  parent.rollbacks.push(...nested.rollbacks);
  nested.commits.length = 0;
  nested.rollbacks.length = 0;
}

/** Map driver errors only; application errors keep their identity. */
function normalizeDbError(error: unknown): unknown {
  if (error instanceof KwivaError) return error;
  if (errorCodeOf(error) !== undefined) return mapDbError(error);
  if (typeof error === "object" && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return mapDbError(error);
  }
  return error;
}
