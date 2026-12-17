// After-response tasks — work that must run after the handler produced its
// result but still belongs to the request (M6 deferred dispatch, M5 mail).
//
// Scoped with AsyncLocalStorage so concurrent requests never share a queue.
// Outside a scope the task runs on the next microtask (fire-and-forget).

import { createAsyncLocalStorage } from "../context/async-storage";

import { createLogger } from "../logger";

export type AfterResponseTask = () => void | Promise<void>;

const storage = createAsyncLocalStorage<AfterResponseTask[]>();

const logger = createLogger();

async function drain(tasks: AfterResponseTask[]): Promise<void> {
  while (tasks.length > 0) {
    const task = tasks.shift();
    if (task === undefined) continue;
    try {
      await task();
    } catch (error) {
      logger.error("after-response task failed", { error });
    }
  }
}

/**
 * Register work for the current response scope. Outside a scope the task is
 * scheduled on a microtask; it never throws into the caller.
 */
export function afterResponse(task: AfterResponseTask): void {
  const scope = storage.getStore();
  if (scope !== undefined) {
    scope.push(task);
    return;
  }
  queueMicrotask(() => {
    void Promise.resolve()
      .then(task)
      .catch((error: unknown) => {
        logger.error("after-response task failed", { error });
      });
  });
}

/** True when the caller is inside `runWithAfterResponse`. */
export function hasAfterResponseScope(): boolean {
  return storage.getStore() !== undefined;
}

/** Flush pending tasks for the current scope (no-op outside one). */
export async function flushAfterResponse(): Promise<void> {
  const scope = storage.getStore();
  if (scope !== undefined) await drain(scope);
}

/**
 * Run `fn` inside a fresh after-response scope, then drain its tasks even
 * when `fn` throws (the original error still propagates).
 */
export async function runWithAfterResponse<T>(
  fn: () => Promise<T> | T
): Promise<T> {
  const tasks: AfterResponseTask[] = [];
  return storage.run(tasks, async () => {
    try {
      return await fn();
    } finally {
      await drain(tasks);
    }
  });
}
