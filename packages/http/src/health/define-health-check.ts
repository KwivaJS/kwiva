// defineHealthCheck — health probe factory (ADR-0009 shape).
//
// `defineHealthCheck(async () => ({ ok: true }))`; the const name IS the
// identity (callers enforce the `Check` suffix), mirroring defineMiddleware
// and defineController. The unit is opaque to core's `HealthCheckUnit` seam
// and is discovered from `src/app/health`.

import type { HttpContext } from "../pipeline/context";

/** Context handed to a check by the runner. */
export interface HealthCheckContext {
  /** Aborts when the check exceeds its per-check timeout. */
  signal: AbortSignal;
  /** The request context when the check runs from an HTTP route. */
  http?: HttpContext;
}

/** A check's verdict: a bare boolean or a boolean with a human detail. */
export type HealthCheckResult = boolean | { ok: boolean; detail?: string };

export type HealthCheckFn = (
  ctx?: HealthCheckContext
) => HealthCheckResult | Promise<HealthCheckResult>;

/** A health-check unit produced by `defineHealthCheck`. */
export interface HealthCheck {
  readonly kind: "health-check";
  readonly check: HealthCheckFn;
}

/** Define a health check (the const name is its identity). */
export function defineHealthCheck(check: HealthCheckFn): HealthCheck {
  if (typeof check !== "function") {
    throw new TypeError("defineHealthCheck expects a function");
  }
  return { kind: "health-check", check };
}

/** Unwrap a unit, or accept a bare check function (runner convenience). */
export function resolveHealthCheck(
  input: HealthCheck | HealthCheckFn
): HealthCheckFn {
  const check = typeof input === "function" ? input : input.check;
  if (typeof check !== "function") {
    throw new TypeError("health check unit has no check function");
  }
  return check;
}
