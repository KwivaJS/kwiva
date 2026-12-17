// Graceful worker shutdown.
//
// Stops admitting work, lets in-flight attempts drain for `shutdownGraceMs`,
// then aborts their signals. Aborted records are requeued by the worker's
// settlement path, so a shutdown neither loses nor fails work. Extracted from
// `worker.ts` for the file-size budget.

import { KwivaError } from "@kwivajs/core";

import { unregisterWorkerStats } from "../queue/metrics";

import type { WorkerState } from "./worker";

/** Stop polling and drain (or abort) in-flight work. */
export async function stopWorker(state: WorkerState): Promise<void> {
  state.stopped = true;
  if (state.timer !== undefined) clearTimeout(state.timer);
  unregisterWorkerStats(state.readStats);

  const grace = state.options.shutdownGraceMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (grace !== Number.POSITIVE_INFINITY) {
    timer = setTimeout(() => {
      for (const controller of state.aborts.values()) {
        controller.abort(new KwivaError("INTERNAL", "worker shutting down"));
      }
    }, grace);
    const withUnref = timer as unknown as { unref?: () => void };
    if (typeof withUnref.unref === "function") withUnref.unref();
  }

  try {
    // Polls can admit new tasks while draining: await until none remain.
    while (state.tasks.size > 0) {
      await Promise.allSettled([...state.tasks]);
    }
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
