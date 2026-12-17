// Route-rule declarations: a `{ pattern: rules }` map compiled per request.
//
// Patterns are rou3 route patterns, optionally prefixed with an HTTP method
// (`"GET /api/**"`). Matching rules merge from least to most specific, so a
// narrow pattern only overrides what it declares; `cache: false` (or any
// runtime `false`) removes an inherited key instead of overriding it.

import type { CorsOptions } from "../../middleware/cors";
import type { CacheRule } from "../http-cache";

/** Redirect target: a path or an explicit `{ to, status }`. */
export type RedirectRule = string | { to: string; status?: number };

/** SWR shorthand: seconds, or a fresh window plus a stale window. */
export type SwrRule = number | { maxAge: number; staleMaxAge?: number };

/** One pattern's declarative behavior. */
export interface RouteRule {
  /** Extra response headers (merged with less-specific rules). */
  headers?: Record<string, string>;
  /** Redirect instead of running the route. */
  redirect?: RedirectRule;
  /** Proxy the request to another URL instead of running the route. */
  proxy?: string;
  /** CORS policy (`true` = permissive defaults, `false` = reset). */
  cors?: boolean | CorsOptions;
  /**
   * Response cache: an object rule, a shorthand lifetime in seconds
   * (`cache: 60` → `{ maxAge: 60 }`), or `false` to reset an inherited cache.
   */
  cache?: CacheRule | number | false;
  /** Stale-while-revalidate shorthand folded into `cache`. */
  swr?: SwrRule;
  /**
   * ISR shorthand in seconds: `isr: 300` → `{ maxAge: 300, swr: true }`
   * (serve stale, regenerate in the background).
   */
  isr?: number;
  /**
   * Static shorthand: `static: true` sets `prerender` and caches for a year;
   * `static: false` resets an inherited `prerender` marker (cache untouched).
   */
  static?: boolean;
  /** Build-time marker; ignored at runtime. */
  prerender?: boolean;
}

/** The `src/config/routes.ts` section shape. */
export type RouteRulesConfig = Record<string, RouteRule>;
