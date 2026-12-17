// runHealthChecks — execute a named set of checks with per-check timeouts.
//
// Every check is isolated: a thrown error or a timeout becomes an `ok: false`
// entry with a detail, never a rejected batch. Checks run concurrently and
// receive an AbortSignal that fires on timeout (checks that ignore it are
// still bounded by the race). Late settlements are consumed by the race, so
// they cannot surface as unhandled rejections.

import type { HttpContext } from "../pipeline/context";
import {
  resolveHealthCheck,
  type HealthCheck,
  type HealthCheckFn,
  type HealthCheckResult,
} from "./define-health-check";

/** Default per-check budget when the caller does not pass `timeoutMs`. */
export const DEFAULT_HEALTH_TIMEOUT_MS = 5_000;

export type HealthCheckInput = HealthCheck | HealthCheckFn;

/** Named checks: the record key is the reported check name. */
export type HealthCheckMap = Record<string, HealthCheckInput>;

/** One reported check. */
export interface HealthCheckEntry {
  ok: boolean;
  detail?: string;
  /** Wall-clock duration in milliseconds. */
  ms: number;
}

/** The aggregate readiness report. */
export interface HealthCheckReport {
  status: "ok" | "error";
  checks: Record<string, HealthCheckEntry>;
}

export interface RunHealthChecksOptions {
  /** Per-check budget in milliseconds (default 5000). */
  timeoutMs?: number;
  /** Request context handed to checks when mounted as a route. */
  http?: HttpContext;
}

class HealthCheckTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`health check timed out after ${timeoutMs}ms`);
    this.name = "HealthCheckTimeoutError";
  }
}

function resolveTimeout(timeoutMs: number | undefined): number {
  const value = timeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS;
  if (!Number.isFinite(value) || value <= 0) {
    throw new TypeError("health check timeoutMs must be a positive number");
  }
  return value;
}

function elapsed(start: number): number {
  return Math.round(performance.now() - start);
}

function detailOf(error: unknown): string {
  if (error instanceof Error) {
    return error.message === "" ? error.name : error.message;
  }
  return String(error);
}

/** Normalize a check's verdict; an invalid runtime shape fails closed. */
function normalize(result: HealthCheckResult): {
  ok: boolean;
  detail?: string;
} {
  if (typeof result === "boolean") return { ok: result };
  if (
    typeof result === "object" &&
    result !== null &&
    typeof (result as { ok?: unknown }).ok === "boolean"
  ) {
    const { ok, detail } = result as { ok: boolean; detail?: unknown };
    return detail === undefined ? { ok } : { ok, detail: String(detail) };
  }
  return { ok: false, detail: "invalid health check result" };
}

/** Run one check with a timeout; never rejects. */
async function runOne(
  name: string,
  input: HealthCheckInput,
  timeoutMs: number,
  http: HttpContext | undefined
): Promise<[string, HealthCheckEntry]> {
  const started = performance.now();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new HealthCheckTimeoutError(timeoutMs));
    }, timeoutMs);
  });
  const check = resolveHealthCheck(input);
  const pending = Promise.resolve().then(() =>
    check(
      http === undefined
        ? { signal: controller.signal }
        : { signal: controller.signal, http }
    )
  );
  try {
    const result = await Promise.race([pending, timedOut]);
    return [name, { ...normalize(result), ms: elapsed(started) }];
  } catch (error) {
    return [name, { ok: false, detail: detailOf(error), ms: elapsed(started) }];
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Run every named check; the aggregate is `error` when any check fails. */
export async function runHealthChecks(
  checks: HealthCheckMap,
  options: RunHealthChecksOptions = {}
): Promise<HealthCheckReport> {
  const timeoutMs = resolveTimeout(options.timeoutMs);
  const results = await Promise.all(
    Object.entries(checks).map(([name, input]) =>
      runOne(name, input, timeoutMs, options.http)
    )
  );
  const report: Record<string, HealthCheckEntry> = {};
  let status: "ok" | "error" = "ok";
  for (const [name, entry] of results) {
    report[name] = entry;
    if (!entry.ok) status = "error";
  }
  return { status, checks: report };
}
