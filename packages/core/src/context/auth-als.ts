// Ambient auth scope — request-scoped identity without globals (M5, A1).
//
// `runWithAuth` establishes the authenticated identity for the dynamic extent
// of `fn` (including async continuations created inside it). `requireAuth`
// wraps `next()` in this scope, so `authorize()` / ambient `can()` resolve
// the user without threading it through every call — Laravel's
// `auth()->user()` ergonomics, but lexically scoped instead of global state.
//
// The `policies` bag is opaque here on purpose: the registry type lives in
// `@kwivajs/auth`, and core must not depend on auth (the package graph is
// acyclic). Auth casts it to its own `PolicyRegistry`.

import { createAsyncLocalStorage } from "./async-storage";

import type { User } from "./context";

/** Identity visible to ambient authorization checks. */
export interface AuthScope {
  /** Null = explicitly signed out; undefined = no auth ran for this scope. */
  user: User | null | undefined;
  /** Opaque policy bag — interpreted by `@kwivajs/auth`. */
  policies?: unknown;
  /** Opaque session bag — the auth engine's resolved session record. */
  session?: unknown;
  /** Role names granted to the identity (auth engine). */
  roles?: readonly string[];
  /** Active organization context, when the auth engine resolves one. */
  organizationId?: string;
  /** Role held in the active organization. */
  organizationRole?: string;
  /** Opaque permission bag — interpreted by `@kwivajs/auth`. */
  permissions?: unknown;
}

const storage = createAsyncLocalStorage<AuthScope>();

/** Run `fn` with `scope` visible to `currentAuth()` (sync or async). */
export function runWithAuth<T>(scope: AuthScope, fn: () => T): T {
  return storage.run(scope, fn);
}

/** The ambient auth scope, or undefined when no auth scope is active. */
export function currentAuth(): AuthScope | undefined {
  return storage.getStore();
}

/**
 * Symbol key for carrying a scope on a request ctx object. Middleware that
 * establishes identity (e.g. `@kwivajs/auth`'s `requireAuth`) stashes the
 * scope here; the pipeline re-enters it around downstream phases (route
 * hooks, resolvers, handler) so ambient checks keep working after the
 * middleware step returns.
 */
export const authScopeKey = Symbol.for("kwiva.authScope");

/** Stash an auth scope on a ctx-like object. */
export function stashAuthScope(ctx: object, scope: AuthScope): void {
  (ctx as Record<symbol, AuthScope>)[authScopeKey] = scope;
}

/** Read a stashed auth scope, if any. */
export function authScopeOf(ctx: object): AuthScope | undefined {
  return (ctx as Record<symbol, AuthScope | undefined>)[authScopeKey];
}
