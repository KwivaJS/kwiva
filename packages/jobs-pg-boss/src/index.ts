// @kwiva/jobs-pg-boss — opt-in durable queue engine for @kwiva/jobs.

import { getDefaultEngine, setDefaultEngine } from "@kwiva/jobs";

import { createPgBossQueue } from "./engine";

export type {
  PgBossLike,
  PgBossQueue,
  PgBossQueueOptions,
  PGliteLike,
} from "./engine";

/**
 * Install pg-boss as the default queue engine, starting it eagerly so it is
 * usable right after install. The returned disposer stops the engine,
 * restores the previous default engine, and rethrows a failed start.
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
