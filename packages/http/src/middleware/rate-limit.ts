// Rate-limit middleware — fixed-window counter keyed per client (default
// `ctx.ip`). In-memory: correct for single-process deployments; swap the
// counter for a shared store when running multi-instance.

import { KwivaError } from "@kwivajs/core";
import { defineMiddleware, type Middleware } from "./define-middleware";
import type { HttpContext } from "../pipeline/context";
import { getServerConfig } from "../server/options";

export interface RateLimitOptions {
  /** Requests allowed per window. */
  max?: number;
  /** Window length in milliseconds. */
  windowMs?: number;
  /** Bucket key (defaults to the client IP). */
  key?: (ctx: HttpContext) => string;
  /** Message used in the 429 error body. */
  message?: string;
}

interface Window {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Window>();

/** Clear all counters (tests / config reload). */
export function resetRateLimits(): void {
  buckets.clear();
}

function take(bucketKey: string, max: number, windowMs: number): Window {
  const now = Date.now();
  let window = buckets.get(bucketKey);
  if (window === undefined || window.resetAt <= now) {
    window = { count: 0, resetAt: now + windowMs };
    buckets.set(bucketKey, window);
  }
  window.count += 1;
  return window;
}

/** Define a fixed-window rate-limit middleware. */
export function rateLimit(options: RateLimitOptions = {}): Middleware {
  const config = getServerConfig();
  const max = options.max ?? config.rateLimit?.max ?? 60;
  const windowMs = options.windowMs ?? config.rateLimit?.windowMs ?? 60_000;
  return defineMiddleware((ctx, next) => {
    const bucketKey = (options.key ?? ((c) => c.ip))(ctx);
    const window = take(bucketKey, max, windowMs);
    const remaining = Math.max(0, max - window.count);
    const resetSeconds = Math.ceil((window.resetAt - Date.now()) / 1000);
    ctx.header("X-RateLimit-Limit", String(max));
    ctx.header("X-RateLimit-Remaining", String(remaining));
    ctx.header("X-RateLimit-Reset", String(resetSeconds));
    if (window.count > max) {
      ctx.header("Retry-After", String(resetSeconds));
      throw new KwivaError(
        "RATE_LIMITED",
        options.message ?? "Too many requests"
      );
    }
    return next();
  });
}
