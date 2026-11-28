// Route codec — the single implementation of route argument/URL encoding.
//
// Route ids, cache keys, transport calls, and WebSocket URLs all derive from
// these helpers. `client.ts`, `hooks/use-reads.ts` and `hooks/connection.ts`
// delegate here (re-exporting where the barrel exposes a name) so one rule
// serves every call path and the public surface stays unchanged.

import {
  KwivaError,
  type ErrorCode,
  type KwivaErrorOptions,
} from "@kwiva/core/errors";
import { isRecord } from "@kwiva/core/guards";

/** Route call args (`{ params?; query?; body? }`). */
type CodecArgs = Record<string, unknown>;

/** Client-side failure: bad route, missing path param, or normalized HTTP error. */
export class ClientRequestError extends KwivaError {
  readonly status: number;

  constructor(
    code: ErrorCode,
    message: string,
    status: number,
    options: KwivaErrorOptions = {}
  ) {
    super(code, message, options);
    this.name = "ClientRequestError";
    this.status = status;
  }
}

/** Split `PostsController.get` → `["PostsController", "get"]`. */
export function splitRouteId(routeId: string): [string, string] {
  const dot = routeId.lastIndexOf(".");
  if (dot === -1) return [routeId, ""];
  return [routeId.slice(0, dot), routeId.slice(dot + 1)];
}

/**
 * Deep-sort an argument object so `{a, b}` and `{b, a}` share one cache entry
 * and `undefined` values never create phantom keys.
 */
export function canonicalArgs(args: CodecArgs): CodecArgs {
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (isRecord(value)) {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(value).sort()) {
        const entry = value[key];
        if (entry !== undefined) out[key] = walk(entry);
      }
      return out;
    }
    return value;
  };
  return walk(args) as CodecArgs;
}

/** Substitute `:params` from args (throws when a segment is missing). */
export function substitutePath(
  template: string,
  params: Record<string, string> | undefined,
  routeId: string
): string[] {
  return template
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      if (!segment.startsWith(":")) return segment;
      const name = segment.slice(1);
      const value = params?.[name];
      if (value === undefined || value === "") {
        throw new ClientRequestError(
          "VALIDATION",
          `missing path param "${name}" for route "${routeId}"`,
          0
        );
      }
      return value;
    });
}

/** Build a WS/HTTP URL from a route path, params, and query values. */
export function buildRouteUrl(
  baseUrl: string,
  path: string,
  params: Record<string, string> | undefined,
  routeId: string,
  query?: Record<string, string>
): string {
  const segments = substitutePath(path, params, routeId);
  const cleanBase = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  const url = `${cleanBase}/${segments.map(encodeURIComponent).join("/")}`;
  if (query === undefined) return url;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) search.set(key, value);
  const suffix = search.toString();
  return suffix === "" ? url : `${url}?${suffix}`;
}

/**
 * Query key for a route call: `["kwiva", controller, method, args?]`.
 * Segmented (not dotted) so family invalidation (`["kwiva", controller]`)
 * prefix-matches every method — TanStack matches per segment.
 */
export function routeKey(
  routeId: string,
  args?: CodecArgs
): ReadonlyArray<unknown> {
  const [controller, method] = splitRouteId(routeId);
  return args === undefined
    ? ["kwiva", controller, method]
    : ["kwiva", controller, method, canonicalArgs(args)];
}
