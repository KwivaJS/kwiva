// Response-cache options (route-rule `cache` shape) and their normalization.
//
// One declarative rule drives storage TTL, the stale window, key narrowing,
// privacy, tags and the headers advertised to clients. `resolveCacheRule`
// fills defaults once so the read/write paths never re-check optional fields.

/** A declarative response-cache rule (route-rule `cache` value). */
export interface CacheRule {
  /** Fresh lifetime in seconds. Defaults to 60. */
  maxAge?: number;
  /** Serve stale while revalidating in the background. */
  swr?: boolean;
  /** Extra seconds a stale entry may still be served (implies `swr`). */
  staleMaxAge?: number;
  /** Tags recorded for `invalidateTags()` (the route tag is always added). */
  tags?: string[];
  /**
   * Query parameters that participate in the cache key. `true` keeps the
   * whole query string; an array keeps only the named parameters (in sorted,
   * repeated-value order); omitted/`false` ignores the query entirely.
   */
  allowQuery?: boolean | string[];
  /** Cache requests carrying `Authorization` (default false: bypass). */
  allowAuthorization?: boolean;
  /** Cache requests carrying `Cookie` (default false: bypass). */
  allowCookies?: boolean;
  /** Request headers that participate in the key (and in `Vary`). */
  varies?: string[];
  /** Advertise `Cache-Control` to clients (default true). */
  sendCacheControl?: boolean;
  /** `X-Cache` status header: false disables, a string renames it. */
  cacheStatusHeader?: boolean | string;
}

/** Default fresh lifetime for a cache rule without `maxAge`. */
export const DEFAULT_CACHE_MAX_AGE = 60;

/** A cache rule with every default resolved. */
export interface ResolvedCacheRule {
  maxAge: number;
  staleMaxAge: number;
  swr: boolean;
  tags: string[];
  allowQuery: boolean | string[];
  allowAuthorization: boolean;
  allowCookies: boolean;
  varies: string[];
  sendCacheControl: boolean;
  /** Name of the status header, or false to omit it. */
  cacheStatusHeader: string | false;
}

function seconds(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

/** Resolve a rule's defaults (TTL, stale window, header names). */
export function resolveCacheRule(rule: CacheRule = {}): ResolvedCacheRule {
  const maxAge = seconds(rule.maxAge, DEFAULT_CACHE_MAX_AGE);
  // A stale window only exists when SWR was asked for explicitly.
  const swr = rule.swr === true || rule.staleMaxAge !== undefined;
  const staleMaxAge = swr ? seconds(rule.staleMaxAge, maxAge) : 0;
  return {
    maxAge,
    staleMaxAge,
    swr,
    tags: rule.tags ?? [],
    allowQuery: rule.allowQuery ?? false,
    allowAuthorization: rule.allowAuthorization === true,
    allowCookies: rule.allowCookies === true,
    varies: rule.varies ?? [],
    sendCacheControl: rule.sendCacheControl !== false,
    cacheStatusHeader:
      rule.cacheStatusHeader === false
        ? false
        : typeof rule.cacheStatusHeader === "string"
          ? rule.cacheStatusHeader
          : "x-cache",
  };
}

/** Synthesized `Cache-Control` for a resolved rule. */
export function cacheControlFor(rule: ResolvedCacheRule): string {
  // Requests with credentials are cached per credential hash, so the response
  // is private to that client; public responses may be shared downstream.
  const scope =
    rule.allowAuthorization || rule.allowCookies ? "private" : "public";
  const parts = [scope, `max-age=${rule.maxAge}`];
  if (rule.swr) parts.push(`stale-while-revalidate=${rule.staleMaxAge}`);
  return parts.join(", ");
}

/** Merge stored `Vary` values with the ones this rule requires. */
export function varyFor(
  existing: readonly string[],
  rule: ResolvedCacheRule
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (name: string): void => {
    const token = name.trim().toLowerCase();
    if (token === "" || seen.has(token)) return;
    seen.add(token);
    out.push(token);
  };
  // A cached response varies by encoding even when the origin forgot to say so.
  add("accept-encoding");
  for (const value of existing) {
    for (const token of value.split(",")) add(token);
  }
  for (const token of rule.varies) add(token);
  if (rule.allowAuthorization) add("authorization");
  if (rule.allowCookies) add("cookie");
  return out;
}
