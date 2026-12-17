// Built-in dependency checks: database and cache.
//
// Storage/queue probes are intentionally absent: each would add a package
// edge that health does not need (AGENTS.md package-graph rule). Failures
// throw; the runner captures them as `ok: false` entries with the message.

import { getCache } from "@kwivajs/core";
import { getKysely } from "@kwivajs/data";

import { defineHealthCheck, type HealthCheck } from "./define-health-check";

/** Database reachability: one trivial `select 1` on the installed handle. */
export function databaseCheck(): HealthCheck {
  return defineHealthCheck(async () => {
    await getKysely()
      .selectNoFrom((eb) => eb.lit(1).as("ok"))
      .executeTakeFirst();
    return { ok: true };
  });
}

/** Cache reachability: set, read back, and delete a unique probe key. */
export function cacheCheck(): HealthCheck {
  return defineHealthCheck(async () => {
    const cache = getCache();
    const key = `health:probe:${crypto.randomUUID()}`;
    const value = crypto.randomUUID();
    try {
      await cache.set(key, value, { ttl: 10_000 });
      const read = await cache.get(key);
      if (read !== value) {
        return { ok: false, detail: "cache probe returned a different value" };
      }
      return { ok: true };
    } finally {
      await cache.delete(key).catch(() => undefined);
    }
  });
}
