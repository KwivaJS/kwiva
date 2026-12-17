// Ambient database access + transaction scope.
//
// Ambient instance is configured once at boot (`configureDatabase`); tests
// use isolated instances via `createKysely` + `configureDatabase` per file.
// Nested `transaction()` calls reuse the ambient transaction through
// AsyncLocalStorage — Kysely turns the inner call into a savepoint
// (10-database.md: "nested environments reuse the ambient transaction").
//
// The outermost call can retry serialization failures and deadlocks; every
// attempt runs in a fresh driver transaction and core scope, so hooks from a
// failed attempt never reach the attempt that commits.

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
  sleep,
} from "@kwivajs/core";

import { getKysely, mapDbError } from "../dialect/kysely";
import { errorCodeOf } from "../query/state";

type AnyDb = Kysely<Record<string, Record<string, unknown>>>;
type Scope = NonNullable<ReturnType<typeof currentTransaction>>;
type FlushError = (error: unknown, phase: "commit" | "rollback") => void;

/** Exponential backoff for transaction retries (milliseconds). */
export interface TransactionBackoff {
  /** First delay; doubles per retry. Default 25. */
  baseMs?: number;
  /** Cap for one delay. Default 1000. */
  maxMs?: number;
  /** Randomize each delay (full jitter). Default true. */
  jitter?: boolean;
}

/**
 * Options for the outermost transaction. Nested calls are savepoints (or join
 * an outer core scope) and ignore these options: only the root retries.
 */
export interface TransactionOptions {
  /**
   * Retries after a serialization failure (`40001`) or deadlock (`40P01`).
   * Default 3 (so at most 4 attempts). Every attempt gets a fresh scope.
   */
  retries?: number;
  backoff?: TransactionBackoff;
}

interface ResolvedBackoff {
  baseMs: number;
  maxMs: number;
  jitter: boolean;
}

/** SQLSTATEs safe to retry: the transaction did not commit. */
const RETRYABLE = new Set(["40001", "40P01"]);
const DEFAULT_RETRIES = 3;
const DEFAULT_BACKOFF: ResolvedBackoff = {
  baseMs: 25,
  maxMs: 1000,
  jitter: true,
};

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
 * (`@kwivajs/core`): `onTransactionCommit` callbacks (e.g. `afterCommit`
 * dispatches) flush after the driver commits, rollback callbacks on throw.
 * A savepoint gets its own scope: callbacks registered inside it are adopted
 * by the parent on success and flushed on rollback, so a rolled-back
 * savepoint can never leak callbacks into the outer commit.
 *
 * Only the root retries (serialization failures and deadlocks, see
 * `TransactionOptions`); a failed attempt is rolled back and its scope
 * flushed as rollback before the next attempt starts.
 */
export async function transaction<R>(
  fn: () => Promise<R>,
  options: TransactionOptions = {}
): Promise<R> {
  try {
    const existing = ambientTx.getStore();
    if (existing !== undefined) return await inSavepoint(existing, fn);
    // A core scope without an ambient db transaction: join the outer scope
    // instead of opening an independent base transaction that would commit
    // even when the outer one rolls back.
    if (currentTransactionId() !== undefined) return await fn();
    return await inRoot(fn, options);
  } catch (error) {
    throw normalizeDbError(error);
  }
}

async function inRoot<R>(
  fn: () => Promise<R>,
  options: TransactionOptions
): Promise<R> {
  const retries = retryCount(options.retries);
  const backoff = resolveBackoff(options.backoff);
  for (let attempt = 0; ; attempt++) {
    try {
      return await rootAttempt(fn);
    } catch (error) {
      // Classify the raw driver error: normalizeDbError runs only after the
      // loop, so the SQLSTATE is still visible here.
      if (attempt >= retries || !isRetryable(error)) throw error;
      await sleep(delayFor(attempt, backoff));
    }
  }
}

/** One root attempt: its own driver transaction and core scope. */
function rootAttempt<R>(fn: () => Promise<R>): Promise<R> {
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
      // The attempt failed: drop its commit hooks, run its rollback hooks.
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

/** Clamp a caller-supplied retry count; non-finite values fall back. */
function retryCount(retries: number | undefined): number {
  if (retries === undefined || !Number.isFinite(retries))
    return DEFAULT_RETRIES;
  return Math.max(0, Math.floor(retries));
}

function resolveBackoff(
  backoff: TransactionBackoff | undefined
): ResolvedBackoff {
  return {
    baseMs: nonNegative(backoff?.baseMs, DEFAULT_BACKOFF.baseMs),
    maxMs: nonNegative(backoff?.maxMs, DEFAULT_BACKOFF.maxMs),
    jitter: backoff?.jitter ?? DEFAULT_BACKOFF.jitter,
  };
}

function nonNegative(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(0, value);
}

/** Exponential ceiling (capped), optionally full-jittered. */
function delayFor(attempt: number, backoff: ResolvedBackoff): number {
  const ceiling = Math.min(backoff.maxMs, backoff.baseMs * 2 ** attempt);
  return backoff.jitter ? Math.floor(Math.random() * ceiling) : ceiling;
}

/** A driver error whose SQLSTATE says the transaction can be replayed. */
function isRetryable(error: unknown): boolean {
  const code = errorCodeOf(error);
  return code !== undefined && RETRYABLE.has(code);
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
