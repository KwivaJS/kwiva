// @kwiva/jobs-pg-boss — opt-in durable queue engine for @kwiva/jobs.

import {
  resetDefaultEngine,
  setDefaultEngine,
  type QueueEngine,
} from "@kwiva/jobs";

import { definePgBossQueue } from "./engine";

export { definePgBossQueue } from "./engine";
export type { PgBossLike, PgBossQueue, PgBossQueueOptions } from "./engine";

/** Install pg-boss as the default queue engine; returns an uninstaller. */
export function installPgBossQueue(
  options: Parameters<typeof definePgBossQueue>[0] = {}
): () => void {
  setDefaultEngine(definePgBossQueue(options) as QueueEngine);
  return () => resetDefaultEngine();
}
