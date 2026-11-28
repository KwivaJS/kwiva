// @kwiva/jobs-pg-boss — opt-in durable queue engine for @kwiva/jobs.

import {
  resetDefaultEngine,
  setDefaultEngine,
  type QueueEngine,
} from "@kwiva/jobs";

import { createPgBossQueue } from "./engine";

export type { PgBossLike, PgBossQueue, PgBossQueueOptions } from "./engine";

/** Install pg-boss as the default queue engine; returns an uninstaller. */
export function installPgBossQueue(
  options: Parameters<typeof createPgBossQueue>[0] = {}
): () => void {
  setDefaultEngine(createPgBossQueue(options) as QueueEngine);
  return () => resetDefaultEngine();
}
