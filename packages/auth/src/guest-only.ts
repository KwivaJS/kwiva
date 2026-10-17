// guestOnly — the inverse of `requireAuth` (M5, A2).
//
// Login/register pages and credential endpoints run behind this: anonymous
// requests proceed (with null session/user attached for uniform downstream
// code), while authenticated requests short-circuit — a redirect for page
// requests (`redirectTo`, Laravel's `guest` → HOME default) or a typed
// `CONFLICT` error for API calls.

import { runWithAuth, stashAuthScope } from "@kwiva/core";
import { error, type Middleware } from "@kwiva/http";

import type { Policy } from "./define-policy";
import {
  getDefaultRegistry,
  PolicyRegistry,
  type PolicyRegistryLike,
} from "./policy-registry";
import { getSession } from "./session";
import { resolveSessionParams, type RequireAuthOptions } from "./require-auth";

/** Options for `guestOnly` (session inputs mirror `requireAuth`). */
export interface GuestOnlyOptions {
  secret?: string;
  maxAge?: number;
  cookie?: RequireAuthOptions["cookie"];
  store?: RequireAuthOptions["store"];
  users?: RequireAuthOptions["users"];
  policies?: PolicyRegistryLike | Record<string, Policy<never>>;
  /**
   * Redirect target for authenticated requests (page flows). When omitted,
   * authenticated API calls short-circuit to `CONFLICT`.
   */
  redirectTo?: string;
}

/** `guestOnly` middleware — proceed anonymous, short-circuit authed. */
export function guestOnly(options: GuestOnlyOptions = {}): Middleware {
  return {
    step: async (ctx, next) => {
      const params = resolveSessionParams(ctx, options);
      const session = await getSession(ctx.request, params);
      let registry: PolicyRegistryLike = getDefaultRegistry();
      if (options.policies !== undefined) {
        if (
          typeof (options.policies as PolicyRegistryLike).resolve === "function"
        ) {
          registry = options.policies as PolicyRegistryLike;
        } else {
          const mapped = new PolicyRegistry();
          mapped.register(options.policies as Record<string, Policy<never>>);
          registry = mapped;
        }
      }
      if (session === null) {
        const scope = { user: null, policies: registry };
        stashAuthScope(ctx, scope);
        return runWithAuth(scope, () =>
          next({
            session: null,
            user: null,
            can: () => false,
          })
        );
      }
      if (options.users !== undefined) {
        const found = await options.users.findById(session.userId);
        // Unknown user id on a live session: treat as anonymous rather than
        // short-circuiting — the session is stale, not forged.
        if (found === null) {
          const scope = { user: null, policies: registry };
          stashAuthScope(ctx, scope);
          return runWithAuth(scope, () =>
            next({
              session: null,
              user: null,
              can: () => false,
            })
          );
        }
      }
      if (options.redirectTo !== undefined) {
        return ctx.redirect(options.redirectTo);
      }
      return error("CONFLICT", "Already authenticated");
    },
  };
}
