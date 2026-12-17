// defineTask — scheduled / console tasks (M6, batch 6.2).
//
// Identity is the const reference: `const CleanupTask = defineTask({...})`.
// Const names must end with the `Task` suffix. No string name argument.
// Tasks without `schedule` are manual-only (`runTask`, future `kwiva task`).
//
// `kwiva task <name>` CLI wiring is DEFERRED to M8 (needs the CLI package).

import { createLogger } from "@kwivajs/core";
import type { Logger } from "@kwivajs/core";

import { assertFunction } from "../config/assert";

/** Context passed to every task handler. */
export interface TaskContext {
  readonly now: Date;
  readonly logger: Logger;
}

/** Options accepted by `defineTask`. */
export interface DefineTaskOptions {
  /** 5-field cron expression or `@macro` (undefined = manual-only). */
  readonly schedule?: string;
  readonly description?: string;
  /** Overlap guard (default `false`; see `withoutOverlapping`). */
  readonly preventOverlapping?: boolean;
  /** Fires after a successful run (also via the scheduler wrapper). */
  readonly onSuccess?: () => void | Promise<void>;
  /** Fires with the error after a failed run (error still propagates). */
  readonly onFailure?: (error: unknown) => void | Promise<void>;
  readonly handler: (ctx: TaskContext) => unknown | Promise<unknown>;
}

/** A defined task. Identity is the object reference. */
export interface Task {
  readonly kind: "task";
  readonly schedule: string | undefined;
  readonly description: string | undefined;
  readonly preventOverlapping: boolean;
  readonly onSuccess: (() => void | Promise<void>) | undefined;
  readonly onFailure: ((error: unknown) => void | Promise<void>) | undefined;
  readonly handler: (ctx: TaskContext) => unknown | Promise<unknown>;
}

/** Define a scheduled/console task (const name ends with `Task`). */
export function defineTask(options: DefineTaskOptions): Task {
  assertFunction(options.handler, "defineTask requires a `handler` function");
  return Object.freeze({
    kind: "task" as const,
    schedule: options.schedule,
    description: options.description,
    preventOverlapping: options.preventOverlapping ?? false,
    onSuccess: options.onSuccess,
    onFailure: options.onFailure,
    handler: options.handler,
  });
}

/** Programmatic/CLI invocation context overrides. */
export interface RunTaskOptions {
  readonly now?: Date;
  readonly logger?: Logger;
}

/**
 * Invoke a task directly (programmatic use, tests, future `kwiva task`).
 * Fires `onSuccess`/`onFailure`; failures propagate to the caller.
 */
export async function runTask(
  task: Task,
  opts: RunTaskOptions = {}
): Promise<unknown> {
  const ctx: TaskContext = {
    now: opts.now ?? new Date(),
    logger: opts.logger ?? createLogger(),
  };
  try {
    const result = await task.handler(ctx);
    await task.onSuccess?.();
    return result;
  } catch (err: unknown) {
    await task.onFailure?.(err);
    throw err;
  }
}
