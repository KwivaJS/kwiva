// guestOnly — the inverse of `requireAuth`.
//
// Anonymous requests proceed with null session/user attached (uniform
// downstream code); authenticated requests short-circuit: a redirect for page
// flows (`redirectTo`) or a typed `CONFLICT` error for API calls.

import { runWithAuth, stashAuthScope } from "@kwivajs/core";
import { error, type Middleware } from "@kwivajs/http";

import { permissionView } from "../authorization/bridge";
import { resolveSession } from "../server/session";
import {
  resolveAuthInstance,
  resolveAuthRegistry,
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
  ctx: Parameters<typeof resolveAuthRegistry>[0],
  options: GuestOnlyOptions
) {
  return {
    user: null,
    policies: resolveAuthRegistry(ctx, options),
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
        const scope = anonymousScope(ctx, options);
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
