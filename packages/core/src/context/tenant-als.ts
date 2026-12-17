// Ambient tenant scope — request-scoped tenancy without threading ids everywhere.
//
// `runWithTenant` establishes the resolved tenant for the dynamic extent of
// `fn` (including async continuations created inside it). `tenancy`
// middleware in @kwivajs/http (M11a wiring) or the tenancy provider resolves
// the id once per request and re-enters this scope; `cache`/`kv` read it to
// prefix keys automatically (10-database.md#state-isolation).
//
// Cross-tenant keys are structurally unreachable: every key flows through
// `tenantKeyToken()` which percent-encodes the id into one injective,
// path-safe segment (no lossy separator replacement).

import { createAsyncLocalStorage } from "./async-storage";

export interface TenantScope {
  /** The resolved tenant routing id (slug / tenant id). */
  tenantId: string;
}

const storage = createAsyncLocalStorage<TenantScope>();

/** Run `fn` with `scope` visible to `currentTenant()` (sync or async). */
export function runWithTenant<T>(scope: TenantScope, fn: () => T): T {
  return storage.run(scope, fn);
}

/** The ambient tenant scope, or undefined when tenancy is off / not active. */
export function currentTenant(): TenantScope | undefined {
  return storage.getStore();
}

/** Escape a tenant id into one injective key/path-safe token. */
export function tenantKeyToken(tenantId: string): string {
  return encodeURIComponent(tenantId);
}

/** Prefix to apply to a composite key, or "" when no tenant scope is active. */
export function tenantPrefix(): string {
  const scope = storage.getStore();
  return scope === undefined ? "" : `${tenantKeyToken(scope.tenantId)}:`;
}
