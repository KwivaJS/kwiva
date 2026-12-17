// Server-Timing middleware: stage a `Server-Timing` response header and
// expose a per-request recorder so handlers can append their own named
// durations. `next()` only continues the chain in the Kwiva pipeline, so the
// middleware measures its own pre-pass; downstream phases report through
// `timingFor(ctx)`.

import { defineMiddleware, type Middleware } from "./define-middleware";

/** Append a named duration (milliseconds) to the request's Server-Timing. */
export type TimingRecorder = (name: string, ms: number) => void;

interface TimingEntry {
  name: string;
  duration: number;
}

const recorders = new WeakMap<object, TimingRecorder>();

/** The Server-Timing recorder for this request, when `serverTiming()` ran. */
export function timingFor(ctx: object): TimingRecorder | undefined {
  return recorders.get(ctx);
}

const INVALID_METRIC_CHAR = /[^!#$%&'*+\-.^_`|~0-9A-Za-z]/g;

function metricName(name: string): string {
  const cleaned = name.replace(INVALID_METRIC_CHAR, "_");
  return cleaned === "" ? "timing" : cleaned;
}

function durationOf(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.round(ms * 100) / 100;
}

function serialize(entries: readonly TimingEntry[]): string {
  return entries
    .map((entry) => `${entry.name};dur=${entry.duration}`)
    .join(", ");
}

/** Define a Server-Timing middleware with a handler-facing recorder. */
export function serverTiming(): Middleware {
  return defineMiddleware((ctx, next) => {
    const entries: TimingEntry[] = [];
    const recorder: TimingRecorder = (name, ms) => {
      entries.push({ name: metricName(name), duration: durationOf(ms) });
      ctx.header("Server-Timing", serialize(entries));
    };
    recorders.set(ctx, recorder);
    const started = performance.now();
    const result = next();
    recorder("middleware", performance.now() - started);
    return result;
  });
}
