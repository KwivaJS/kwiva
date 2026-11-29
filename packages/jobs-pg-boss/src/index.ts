// @kwiva/jobs-pg-boss — opt-in durable queue engine for @kwiva/jobs.

import {
  resetDefaultEngine,
  setDefaultEngine,
  type QueueEngine,
} from "@kwiva/jobs";

import { createPgBossQueue } from "./engine";

export type {
  PgBossLike,
  PgBossQueue,
  PgBossQueueOptions,
  PGliteLike,
} from "./engine";

/**
 * Install pg-boss as the default queue engine. The returned disposer stops a
 * durable engine (releasing its boss) before restoring the previous engine.
 */
export function installPgBossQueue(
  options: Parameters<typeof createPgBossQueue>[0] = {}
): () => Promise<void> {
  const engine = createPgBossQueue(options);
  setDefaultEngine(engine as QueueEngine);
  return async () => {
    await engine.stop();
    resetDefaultEngine();
  };
}
