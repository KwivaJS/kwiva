// guestOnly — the inverse of `requireAuth`.
//
// Anonymous requests proceed with null session/user attached (uniform
// downstream code); authenticated requests short-circuit: a redirect for page
// flows (`redirectTo`) or a typed `CONFLICT` error for API calls.

import { runWithAuth, stashAuthScope } from "@kwiva/core";
import { error, type Middleware } from "@kwiva/http";

import { permissionView } from "../authorization/bridge";
import type { Policy } from "../policy/define-policy";
import { normalizeRegistry, type PolicyRegistryLike } from "../policy/registry";
import { resolveSession } from "../server/session";
import {
  resolveAuthInstance,
  type AuthMiddlewareOptions,
} from "./require-auth";

/** Options for `guestOnly` (session inputs mirror `requireAuth`). */
export interface GuestOnlyOptions extends AuthMiddlewareOptions {
  /**
   * Redirect target for authenticated requests (page flows). When omitted,
   * authenticated API calls short-circuit to `CONFLICT`.
   */
  redirectTo?: string;
}

function anonymousScope(
  policies: PolicyRegistryLike | Record<string, Policy<never>> | undefined
) {
  return {
    user: null,
    policies: normalizeRegistry(policies),
    permissions: permissionView(undefined, { roles: [] }),
  };
}

/** `guestOnly` middleware — proceed anonymous, short-circuit authed. */
export function guestOnly(options: GuestOnlyOptions = {}): Middleware {
  return {
    step: async (ctx, next) => {
      const instance = resolveAuthInstance(ctx, options);
      const resolved = await resolveSession(instance, ctx.request);
      if (resolved.session === null || resolved.user === null) {
        const scope = anonymousScope(options.policies);
        stashAuthScope(ctx, scope);
        return runWithAuth(scope, () =>
          next({ session: null, user: null, can: () => false })
        );
      }
      if (options.redirectTo !== undefined) {
        return ctx.redirect(options.redirectTo);
      }
      return error("CONFLICT", "Already authenticated");
    },
  };
}
