// Health config section (`src/config/health.ts`).
//
// The handler itself is configured by code (checks); this section only carries
// the optional knobs a deployment may want to vary: route paths, per-check
// budget and the readiness error status.

import { isRecord } from "@kwivajs/core";

export interface HealthConfig {
  /** Liveness endpoint (default `/health`). */
  path?: string;
  /** Explicit liveness alias (default `${path}/live`). */
  livePath?: string;
  /** Readiness endpoint (default `${path}/ready`). */
  readyPath?: string;
  /** Per-check budget in milliseconds. */
  timeoutMs?: number;
  /** Status returned when a check fails (default 503). */
  errorStatus?: number;
}

function pathValue(value: unknown, key: string): string {
  if (typeof value !== "string" || !value.startsWith("/")) {
    throw new TypeError(
      `config.health.${key} must be a path starting with "/"`
    );
  }
  return value;
}

/** Validate `src/config/health.ts` and return the normalized section. */
export function validateHealthConfig(section: unknown): HealthConfig {
  if (section === undefined) return {};
  if (!isRecord(section)) {
    throw new TypeError("config.health must be an object");
  }
  const out: HealthConfig = {};
  for (const key of ["path", "livePath", "readyPath"] as const) {
    if (section[key] !== undefined) out[key] = pathValue(section[key], key);
  }
  for (const key of ["timeoutMs", "errorStatus"] as const) {
    const value = section[key];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
      throw new TypeError(`config.health.${key} must be a positive integer`);
    }
    if (key === "errorStatus" && value > 599) {
      throw new TypeError("config.health.errorStatus must be an HTTP status");
    }
    out[key] = value;
  }
  return out;
}
