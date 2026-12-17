// healthResponse / livenessResponse — pure Response builders.
//
// Liveness is deliberately dependency-free: a process that answers the route
// is alive even when the database is down. Readiness runs the checks and maps
// the aggregate to 200 (all up) or 503 (any down).

import {
  runHealthChecks,
  type HealthCheckMap,
  type RunHealthChecksOptions,
} from "./run-health-checks";

export type HealthMode = "live" | "ready";

export interface HealthResponseOptions extends RunHealthChecksOptions {
  /** `live` skips every check; `ready` (default) runs them. */
  mode?: HealthMode;
  /** Status for a failed readiness report (default 503). */
  errorStatus?: number;
}

const JSON_HEADERS: Record<string, string> = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

/** Liveness: 200 `{ status: "ok" }` with no dependency calls. */
export function livenessResponse(): Response {
  return json({ status: "ok" });
}

/** Liveness (no checks) or readiness (checks → 200/503), as a Response. */
export async function healthResponse(
  checks: HealthCheckMap,
  options: HealthResponseOptions = {}
): Promise<Response> {
  if ((options.mode ?? "ready") === "live") return livenessResponse();
  const report = await runHealthChecks(checks, options);
  return json(
    report,
    report.status === "ok" ? 200 : (options.errorStatus ?? 503)
  );
}
