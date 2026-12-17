// Cache-key construction for HTTP responses.
//
// The key is `method:path` plus only the request material the rule opted into
// (allowlisted query, allowlisted headers, credential hashes). Tenant scope is
// not part of the key text: the core `Cache` facade prefixes every key with the
// ambient tenant token, so the same URL under two tenants never collides. The
// in-flight map has no facade around it, so it includes the tenant token.

import { currentTenant } from "@kwivajs/core";

import type { ResolvedCacheRule } from "./options";

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** Stable 32-bit FNV-1a hash as 8 hex chars (keys stay bounded). */
export function shortHash(value: string): string {
  let hash = FNV_OFFSET;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** Tag carried by every entry cached for a route path. */
export function routeTag(pathname: string): string {
  return `route:${pathname}`;
}

/** Stable query string restricted to the allowlisted parameters. */
function allowlistedQuery(url: URL, allow: boolean | string[]): string {
  if (allow === true) return url.searchParams.toString();
  if (allow === false) return "";
  if (allow.length === 0) return "";
  const params = new URLSearchParams();
  for (const name of [...allow].sort()) {
    for (const value of url.searchParams.getAll(name)) {
      params.append(name, value);
    }
  }
  return params.toString();
}

/** Append `name=hash(value)` when the header is present. */
function headerPart(parts: string[], request: Request, name: string): void {
  const value = request.headers.get(name);
  if (value === null) return;
  parts.push(`${name}=${shortHash(value)}`);
}

/**
 * Compute the cache key for a request under a resolved rule.
 *
 * Credentials that were allowlisted are folded in by hash so two users never
 * share an entry; tenant isolation is applied by the `Cache` facade.
 */
export function responseCacheKey(
  request: Request,
  rule: ResolvedCacheRule
): string {
  const url = new URL(request.url);
  const parts = ["http", request.method.toUpperCase(), url.pathname];
  const query = allowlistedQuery(url, rule.allowQuery);
  if (query !== "") parts.push(query);
  if (rule.allowAuthorization) headerPart(parts, request, "authorization");
  if (rule.allowCookies) headerPart(parts, request, "cookie");
  for (const name of rule.varies)
    headerPart(parts, request, name.toLowerCase());
  return parts.join(":");
}

/** Ambient tenant id, or "" when tenancy is off (in-flight keys only). */
export function tenantScopeToken(): string {
  return currentTenant()?.tenantId ?? "";
}

/** In-flight dedupe key: tenant-qualified so tenants never share a promise. */
export function inflightKey(cacheKey: string): string {
  return `${tenantScopeToken()}\u0000${cacheKey}`;
}
