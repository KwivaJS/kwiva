// `db` helper — the transaction + ambient access surface services use
// (`context.db.transaction(...)`, seeders' `db.upsert(...)`).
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
  currentTransactionId,
  flushTransactionCommit,
  flushTransactionRollback,
  runInTransaction,
} from "@kwiva/core";

import { getKysely, mapDbError } from "./kysely";

type AnyDb = Kysely<Record<string, Record<string, unknown>>>;

const ambientTx = new AsyncLocalStorage<AnyDb>();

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
 * Nested calls join the scope without flushing.
 */
export async function transaction<R>(fn: () => Promise<R>): Promise<R> {
  const existing = ambientTx.getStore();
  try {
    if (existing !== undefined || currentTransactionId() !== undefined) {
      return await (existing ?? getKysely())
        .transaction()
        .execute((trx) => ambientTx.run(trx as AnyDb, fn));
    }
    return await runInTransaction(crypto.randomUUID(), async () => {
      try {
        const result = await getKysely()
          .transaction()
          .execute((trx) => ambientTx.run(trx as AnyDb, fn));
        await flushTransactionCommit((error, phase) => {
          createLogger().error(`transaction ${phase} hook failed`, {
            error: error instanceof Error ? error.message : String(error),
          });
        });
        return result;
      } catch (error) {
        await flushTransactionRollback();
        throw error;
      }
    });
  } catch (error) {
    throw mapDbError(error);
  }
}

/**
 * Idempotent write: update the first row matching `match`, or create it.
 * Runs atomically (nested-safe). Writes stamp nothing implicitly — callers
 * (seeders) pass full values.
 */
export async function upsert(
  model: object,
  match: Record<string, unknown>,
  values: Record<string, unknown>
): Promise<unknown> {
  return transaction(async () => {
    const found = await (
      model as unknown as {
        whereRecord(r: unknown): { first(): Promise<unknown> };
      }
    )
      .whereRecord(match)
      .first();
    if (found !== undefined && found !== null) {
      return (found as { update(v: unknown): Promise<unknown> }).update({
        ...values,
        ...match,
      });
    }
    return (
      model as unknown as { create(v: unknown): Promise<unknown> }
    ).create({ ...match, ...values });
  });
}

export const db = { getDb, transaction, upsert };
