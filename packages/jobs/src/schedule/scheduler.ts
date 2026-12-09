// Scheduler: cron evaluation + dispatch through the 6.1 queue (M6, 6.2).
//
// `startScheduler({ tasks, tickMs, clock })` ticks on an interval; `tick(now)`
// is pure evaluation (testable without timers). Due tasks are wrapped as
// ad-hoc jobs and `dispatch`ed — the worker executes them. `withoutOverlapping`
// tasks hold an in-memory lock from dispatch until their job settles, so a
// second tick skips while the previous run is still in flight. Tasks without
// `schedule` are manual-only and always skipped by `tick`.
//
// Timezone: `timeZone` (wired from `JobsConfig.scheduler.timezone` at boot)
// evaluates cron in that IANA zone's wall clock; unset means local time.

import { createLogger } from "@kwiva/core";
import type { Logger } from "@kwiva/core";

import { defineJob } from "../job/definition";
import { dispatch } from "../job/dispatch";
import type { Task } from "../job/define-task";
import { getDefaultEngine } from "../queue/default";
import type { QueueEngine } from "../queue/engine";
import { isDue } from "./parse";
import { assertValidTimeZone } from "./timezone";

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

/** Per-tick context shared by the task helpers. */
interface TickContext {
  readonly engine: QueueEngine;
  readonly logger: Logger;
  readonly locks: Set<Task>;
  readonly timeZone: string | undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Wrap a task as an ad-hoc job. The overlap lock is held from dispatch until
 * the job settles (success, failure, or cancellation) via the `finally`.
 */
function wrapTask(task: Task, ctx: TickContext, now: Date) {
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
        ctx.locks.delete(task);
      }
    },
  });
}

/** Evaluate and dispatch one task; true when it was dispatched. */
async function tickTask(
  ctx: TickContext,
  task: Task,
  now: Date
): Promise<boolean> {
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
  if (!due) return false;
  if (task.preventOverlapping && ctx.locks.has(task)) return false;
  if (task.preventOverlapping) ctx.locks.add(task);
  try {
    await dispatch(wrapTask(task, ctx, now), undefined, { engine: ctx.engine });
    return true;
  } catch (err: unknown) {
    // Dispatch failed: the wrapped job will never run, so release here.
    ctx.locks.delete(task);
    ctx.logger.error("task dispatch failed", { error: errorMessage(err) });
    return false;
  }
}

/** Start the scheduler loop over `tasks`. */
export function startScheduler(options: SchedulerOptions): SchedulerHandle {
  const baseLogger = options.logger ?? createLogger();
  const logger = baseLogger.child({ scope: "jobs-scheduler" });
  const clock = options.clock ?? (() => new Date());
  const engine = options.engine ?? getDefaultEngine();
  const locks = new Set<Task>();
  if (options.timeZone !== undefined) {
    assertValidTimeZone(options.timeZone);
  }
  const ctx: TickContext = {
    engine,
    logger,
    locks,
    timeZone: options.timeZone,
  };

  const tick = async (now: Date = clock()): Promise<TickResult> => {
    const dispatched: Task[] = [];
    const skipped: Task[] = [];
    for (const task of options.tasks) {
      if (await tickTask(ctx, task, now)) dispatched.push(task);
      else skipped.push(task);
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
