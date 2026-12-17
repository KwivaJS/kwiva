// @kwivajs/jobs-pg-boss — durable queue engine, outbox and failed registry for
// @kwivajs/jobs, all sharing pg-boss's Postgres connection.

import { getDefaultEngine, setDefaultEngine } from "@kwivajs/jobs";

import { createPgBossQueue } from "./engine";

export { createPgBossQueue } from "./engine";
export type {
  PgBossLike,
  PgBossQueue,
  PgBossQueueOptions,
  PGliteLike,
} from "./engine";
export { createPgBossOutboxStore } from "./outbox";
export type { PgBossOutboxOptions } from "./outbox";
export { createPgBossFailedRegistry } from "./failed-registry";
export type { PgBossFailedRegistryOptions } from "./failed-registry";
export { createPgBossSchedulerStore } from "./scheduler-store";
export type { PgBossSchedulerStoreOptions } from "./scheduler-store";
export { createPgBossThrottleStore } from "./throttle-store";
export type { PgBossThrottleStoreOptions } from "./throttle-store";
export { createPgBossJobRuntime } from "./runtime";
export type { PgBossJobRuntime, PgBossJobRuntimeOptions } from "./runtime";
export type { DatabaseLike } from "./sql";

/**
 * Install pg-boss as the default queue engine, starting it eagerly so it is
 * usable right after install. Deprecated: prefer a `createJobRuntime` with
 * this engine. The returned disposer stops the engine, restores the previous
 * default engine, and rethrows a failed start.
 */
export function installPgBossQueue(
  options: Parameters<typeof createPgBossQueue>[0] = {}
): () => Promise<void> {
  const previous = getDefaultEngine();
  const engine = createPgBossQueue(options);
  setDefaultEngine(engine);
  let startError: unknown;
  // Keep the rejection handled until the disposer can rethrow it.
  const starting = engine.start().catch((error: unknown) => {
    startError = error;
  });
  return async () => {
    await starting;
    await engine.stop();
    setDefaultEngine(previous);
    if (startError !== undefined) throw startError;
  };
}
