// Scheduler: cron evaluation + dispatch through the queue (M6, 6.2).
//
// `startScheduler({ tasks, tickMs, clock })` ticks on an interval; `tick(now)`
// is pure evaluation (testable without timers). Due tasks are wrapped as
// ad-hoc jobs and `dispatch`ed — the worker executes them.
//
// Distributed state lives behind `SchedulerStore` (scheduler-store.ts):
// - every due task claims its minute slot before dispatch, so a slot runs
//   once across schedulers sharing a store;
// - `preventOverlapping` tasks hold a store lock from dispatch until settle;
// - `missedRunPolicy: "catch-up-one"` replays at most one missed due slot.
// The default store is in-memory (one process); a durable store makes the
// scheduler multi-instance safe. Tasks without `schedule` are manual-only and
// always skipped by `tick`.
//
// Timezone: `timeZone` (wired from `JobsConfig.scheduler.timezone` at boot)
// evaluates cron in that IANA zone's wall clock; unset means local time.

import { createLogger } from "@kwivajs/core";
import type { Logger } from "@kwivajs/core";

import { defineJob } from "../job/definition";
import { dispatch } from "../job/dispatch";
import type { Task } from "../job/define-task";
import { getDefaultEngine } from "../queue/default";
import type { QueueEngine } from "../queue/engine";
import { isDue, previousRun } from "./parse";
import { createMemorySchedulerStore } from "./scheduler-store";
import type { SchedulerStore } from "./scheduler-store";
import { assertValidTimeZone } from "./timezone";

const MINUTE_MS = 60_000;
const DEFAULT_LOCK_TTL_MS = 15 * MINUTE_MS;

/**
 * Missed-run behavior after a gap (process down, store unavailable, ...):
 * - `skip` (default): never replay a missed slot;
 * - `catch-up-one`: run the task once at the next tick when a due slot was
 *   missed, even off-schedule. Never replays more than one run.
 */
export type MissedRunPolicy = "skip" | "catch-up-one";

export interface SchedulerOptions {
  readonly tasks: ReadonlyArray<Task>;
  /** Interval loop in ms (default `60_000`). */
  readonly tickMs?: number;
  /** Clock for `now` (injectable for tests). */
  readonly clock?: () => Date;
  /**
   * IANA zone for cron evaluation (default: local time). Invalid zones
   * throw `TypeError` at startup (fail fast).
   */
  readonly timeZone?: string;
  readonly engine?: QueueEngine;
  readonly logger?: Logger;
  /** Shared scheduler state (default: a fresh in-memory store). */
  readonly store?: SchedulerStore;
  /** Missed-run policy (default `skip`). */
  readonly missedRunPolicy?: MissedRunPolicy;
  /**
   * TTL for `preventOverlapping` locks (default 15 minutes). Bounds a lock
   * left behind by a crashed holder in a durable store.
   */
  readonly overlapLockTtlMs?: number;
}

/** Tick outcome (task references, in configured order). */
export interface TickResult {
  readonly dispatched: Task[];
  readonly skipped: Task[];
}

/** Running scheduler handle. */
export interface SchedulerHandle {
  /** Evaluate all tasks at `now` (defaults to `clock()`). */
  readonly tick: (now?: Date) => Promise<TickResult>;
  /** Halt the interval loop (in-flight jobs keep running). */
  readonly stop: () => void;
}

/**
 * Mark a task as non-overlapping: a new run is skipped while the previous
 * run is still in flight. Returns a new task (the original is untouched).
 */
export function withoutOverlapping(task: Task): Task {
  return Object.freeze({ ...task, preventOverlapping: true });
}

/**
 * Stable scheduler id for a task: index + schedule + description (tasks
 * have no name). Stable across processes while the task array order is
 * stable; reordering `tasks` changes ids and therefore resets the
 * claim/last-run state kept by a durable store.
 */
export function taskId(task: Task, index: number): string {
  return `task:${String(index)}:${task.schedule ?? "manual"}:${task.description ?? ""}`;
}

/** A task paired with its stable scheduler id. */
interface ScheduledTask {
  readonly task: Task;
  readonly id: string;
}

/** Per-tick context shared by the task helpers. */
interface TickContext {
  readonly engine: QueueEngine;
  readonly logger: Logger;
  readonly store: SchedulerStore;
  readonly timeZone: string | undefined;
  readonly lockTtlMs: number;
  readonly missedRunPolicy: MissedRunPolicy;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Minute slot for `now` (the unit claims are keyed by). */
function minuteSlot(now: Date): number {
  return Math.floor(now.getTime() / MINUTE_MS);
}

/** Store lock key for a task's overlap exclusion. */
function overlapLockKey(id: string): string {
  return `scheduler:overlap:${id}`;
}

/** Run a store call; log and return `undefined` when the store fails. */
async function storeCall<T>(
  ctx: TickContext,
  operation: string,
  call: () => Promise<T>
): Promise<T | undefined> {
  try {
    return await call();
  } catch (err: unknown) {
    ctx.logger.error(`scheduler store ${operation} failed`, {
      error: errorMessage(err),
    });
    return undefined;
  }
}

/**
 * Wrap a task as an ad-hoc job. The overlap lock (when present) is held from
 * dispatch until the job settles (success, failure, or cancellation) via the
 * `finally`.
 */
function wrapTask(
  task: Task,
  ctx: TickContext,
  now: Date,
  lockKey: string | undefined
) {
  return defineJob({
    queue: "default",
    tries: 1,
    handler: async () => {
      try {
        await task.handler({ now, logger: ctx.logger });
        await task.onSuccess?.();
      } catch (err: unknown) {
        try {
          await task.onFailure?.(err);
        } catch (hookErr: unknown) {
          ctx.logger.error("task onFailure hook failed", {
            error: errorMessage(hookErr),
          });
        }
        throw err;
      } finally {
        if (lockKey !== undefined) {
          await storeCall(ctx, "unlock", () => ctx.store.unlock(lockKey));
        }
      }
    },
  });
}

/**
 * Lock (when needed), dispatch, and record the run. A dispatch failure
 * releases the overlap lock so the next slot can retry.
 */
async function runTask(
  ctx: TickContext,
  entry: ScheduledTask,
  now: Date,
  slot: number
): Promise<boolean> {
  const { task, id } = entry;
  const lockKey = task.preventOverlapping ? overlapLockKey(id) : undefined;
  if (lockKey !== undefined) {
    const locked = await storeCall(ctx, "tryLock", () =>
      ctx.store.tryLock(lockKey, ctx.lockTtlMs)
    );
    if (locked !== true) return false;
  }
  try {
    await dispatch(wrapTask(task, ctx, now, lockKey), undefined, {
      engine: ctx.engine,
    });
  } catch (err: unknown) {
    // Dispatch failed: the wrapped job will never run, so release here.
    if (lockKey !== undefined) {
      await storeCall(ctx, "unlock", () => ctx.store.unlock(lockKey));
    }
    ctx.logger.error("task dispatch failed", { error: errorMessage(err) });
    return false;
  }
  await storeCall(ctx, "markRun", () =>
    ctx.store.markRun(id, slot, now.getTime())
  );
  return true;
}

/** Claim the slot, then run. Only the first claimer across processes runs. */
async function tickDue(
  ctx: TickContext,
  entry: ScheduledTask,
  now: Date,
  slot: number
): Promise<boolean> {
  const claimed = await storeCall(ctx, "claim", () =>
    ctx.store.claim(entry.id, slot)
  );
  if (claimed !== true) return false;
  return runTask(ctx, entry, now, slot);
}

/**
 * `catch-up-one`: run once when the most recent due slot is later than the
 * last recorded run. The current minute slot is claimed for the catch-up, so
 * two schedulers cannot both replay it and a second tick in the same minute
 * is a no-op. Tasks that never ran are left alone (no immediate first run).
 */
async function tickCatchUp(
  ctx: TickContext,
  entry: ScheduledTask,
  now: Date,
  slot: number
): Promise<boolean> {
  const { task, id } = entry;
  if (task.schedule === undefined) return false;
  let previous: Date | undefined;
  try {
    previous = previousRun(task.schedule, now, ctx.timeZone);
  } catch (err: unknown) {
    ctx.logger.error("task has an invalid schedule", {
      error: errorMessage(err),
    });
    return false;
  }
  if (previous === undefined) return false;
  const last = await storeCall(ctx, "lastRun", () => ctx.store.lastRun(id));
  if (last === undefined || last >= previous.getTime()) return false;
  const claimed = await storeCall(ctx, "claim", () =>
    ctx.store.claim(id, slot)
  );
  if (claimed !== true) return false;
  return runTask(ctx, entry, now, slot);
}

/** Evaluate and dispatch one task; true when it was dispatched. */
async function tickTask(
  ctx: TickContext,
  entry: ScheduledTask,
  now: Date
): Promise<boolean> {
  const { task } = entry;
  if (task.schedule === undefined) return false;
  let due = false;
  try {
    due = isDue(task.schedule, now, ctx.timeZone);
  } catch (err: unknown) {
    ctx.logger.error("task has an invalid schedule", {
      error: errorMessage(err),
    });
    return false;
  }
  const slot = minuteSlot(now);
  if (due) return tickDue(ctx, entry, now, slot);
  if (ctx.missedRunPolicy !== "catch-up-one") return false;
  return tickCatchUp(ctx, entry, now, slot);
}

/** Start the scheduler loop over `tasks`. */
export function startScheduler(options: SchedulerOptions): SchedulerHandle {
  const baseLogger = options.logger ?? createLogger();
  const logger = baseLogger.child({ scope: "jobs-scheduler" });
  const clock = options.clock ?? (() => new Date());
  const engine = options.engine ?? getDefaultEngine();
  const store = options.store ?? createMemorySchedulerStore();
  if (options.timeZone !== undefined) {
    assertValidTimeZone(options.timeZone);
  }
  const entries: ScheduledTask[] = options.tasks.map((task, index) => ({
    task,
    id: taskId(task, index),
  }));
  const ctx: TickContext = {
    engine,
    logger,
    store,
    timeZone: options.timeZone,
    lockTtlMs: options.overlapLockTtlMs ?? DEFAULT_LOCK_TTL_MS,
    missedRunPolicy: options.missedRunPolicy ?? "skip",
  };

  const tick = async (now: Date = clock()): Promise<TickResult> => {
    const dispatched: Task[] = [];
    const skipped: Task[] = [];
    for (const entry of entries) {
      if (await tickTask(ctx, entry, now)) dispatched.push(entry.task);
      else skipped.push(entry.task);
    }
    return { dispatched, skipped };
  };

  const timer = setInterval(() => {
    void tick().catch((err: unknown) => {
      logger.error("scheduler tick failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, options.tickMs ?? 60_000);
  const withUnref = timer as unknown as { unref?: () => void };
  if (typeof withUnref.unref === "function") withUnref.unref();

  return {
    tick,
    stop: () => {
      clearInterval(timer);
    },
  };
}
