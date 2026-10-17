// requireAuth — session middleware (M5).
//
// Extracts the session from the request cookie, resolves the user via the
// user store, and attaches `ctx.session`/`ctx.user`; short-circuits to the
// standard `UNAUTHORIZED` error (via http's `error()`) when absent.
// Downstream runs inside `runWithAuth`, so ambient `can("posts.update")` /
// `authorize(...)` resolve the same user; `ctx.can` is attached as a bound
// closure. Pure-options factory so `make:` scaffolds (M8) can wrap it. Unset
// options fall back to the `auth` config section (`src/config/auth.ts`,
// validated); unset `store` falls back to the shared memory store
// (single-process only).

import {
  runWithAuth,
  stashAuthScope,
  type ConfigDefinition,
  type Session,
  type User,
} from "@kwiva/core";
import { error, type Middleware } from "@kwiva/http";

import {
  validateAuthConfig,
  type AuthConfig,
  type AuthCookieOptions,
} from "./auth-config";
import { can as checkPolicy, splitAbility } from "./define-policy";
import type { Policy } from "./define-policy";
import {
  getDefaultRegistry,
  PolicyRegistry,
  policyFor,
  type PolicyRegistryLike,
} from "./policy-registry";
import {
  defaultSessionStore,
  getSession,
  type SessionStore,
  type UserStore,
} from "./session";

export interface RequireAuthOptions {
  /** HMAC secret (default: `auth.session.secret` from app config). */
  secret?: string;
  /** Lifetime in seconds (default: `auth.session.maxAge` from app config). */
  maxAge?: number;
  cookie?: AuthCookieOptions;
  /** Session persistence (default: shared memory store). */
  store?: SessionStore;
  /**
   * User resolution. When provided, unknown user ids short-circuit to
   * `UNAUTHORIZED`; when omitted, `ctx.user` is the minimal `{ id }`.
   */
  users?: UserStore;
  /**
   * Policy source for `ctx.can` and the ambient scope: a registry, a plain
   * `{ segment: policy }` map, or (default) the module default registry.
   */
  policies?: PolicyRegistryLike | Record<string, Policy<never>>;
}

function configSection(ctx: {
  context: { config: ConfigDefinition };
}): AuthConfig | undefined {
  const section = ctx.context.config.auth;
  if (section === undefined) return undefined;
  validateAuthConfig(section);
  return section;
}

/** Session inputs shared by `requireAuth` and `guestOnly`. */
export interface ResolvedSessionParams {
  secret: string;
  maxAge?: number;
  cookie?: AuthCookieOptions;
  store: SessionStore;
}

/**
 * Resolve secret/lifetime/cookie/store from explicit options with fallback
 * to the `auth` config section. Throws when no secret is available.
 */
export function resolveSessionParams(
  ctx: { context: { config: ConfigDefinition } },
  options: {
    secret?: string;
    maxAge?: number;
    cookie?: AuthCookieOptions;
    store?: SessionStore;
  }
): ResolvedSessionParams {
  const section = configSection(ctx);
  const secret = options.secret ?? section?.session.secret;
  if (secret === undefined || secret === "") {
    throw new Error(
      "auth: no session secret — pass `secret` or configure `src/config/auth.ts`"
    );
  }
  const maxAge = options.maxAge ?? section?.session.maxAge;
  const cookie = options.cookie ?? section?.session.cookie;
  return {
    secret,
    ...(maxAge !== undefined ? { maxAge } : {}),
    ...(cookie !== undefined ? { cookie } : {}),
    store: options.store ?? defaultSessionStore(),
  };
}

function normalizeRegistry(
  input: RequireAuthOptions["policies"]
): PolicyRegistryLike {
  if (input === undefined) return getDefaultRegistry();
  if (
    typeof input === "object" &&
    input !== null &&
    typeof (input as PolicyRegistryLike).resolve === "function"
  ) {
    return input as PolicyRegistryLike;
  }
  const registry = new PolicyRegistry();
  registry.register(input as Record<string, Policy<never>>);
  return registry;
}

/** `requireAuth` middleware — attach session/user or short-circuit 401. */
export function requireAuth(options: RequireAuthOptions = {}): Middleware {
  return {
    step: async (ctx, next) => {
      const params = resolveSessionParams(ctx, options);
      const session: Session | null = await getSession(ctx.request, params);
      if (session === null) {
        return error("UNAUTHORIZED", "Authentication required");
      }
      let user: User;
      if (options.users !== undefined) {
        const found = await options.users.findById(session.userId);
        if (found === null) {
          return error("UNAUTHORIZED", "Authentication required");
        }
        user = found;
      } else {
        user = { id: session.userId };
      }
      const registry = normalizeRegistry(options.policies);
      const can = (ability: string, resource?: unknown): boolean => {
        const { segment, action } = splitAbility(ability);
        const policy = policyFor(segment, registry);
        if (policy === undefined) return false;
        return checkPolicy(policy as Policy<unknown>, user, action, resource);
      };
      const scope = { user, policies: registry };
      // Stashed so the pipeline re-enters the scope around downstream
      // phases (the handler runs after this middleware step returns).
      stashAuthScope(ctx, scope);
      return runWithAuth(scope, () => next({ session, user, can }));
    },
  };
}
