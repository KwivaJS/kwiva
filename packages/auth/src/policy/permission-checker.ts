// Install the HTTP permission seam on an AppContext. Keeping the checker here
// lets @kwivajs/http enforce `route.permission` without depending on @kwivajs/auth.
//
// The checker runs the same precedence as `requireAuth` and ambient checks:
// before hook -> policy rule -> ability map -> deny. It reads the registry from
// the request scope first, then from the app (installed at boot), and only then
// from the deprecated process default.

import {
  authScopeOf,
  type AppContext,
  type RequestContext,
  type User,
} from "@kwivajs/core";

import { permissionViewOf } from "../authorization/bridge";
import { splitAbility } from "./dispatch";
import { decide } from "./precedence";
import {
  getDefaultRegistry,
  policyFor,
  policyRegistryOf,
  type PolicyRegistryLike,
} from "./registry";

/**
 * Install a checker that resolves abilities from policies and the BA ACL.
 * `registry` is the app-scoped registry; when omitted the one already
 * installed on `app` (or the deprecated default) is used.
 */
export function installPermissionChecker(
  app: AppContext,
  registry?: PolicyRegistryLike
): void {
  const installed = registry ?? policyRegistryOf(app);
  app.permissions = {
    can: (ctx: RequestContext, ability: string): boolean => {
      const { segment, action } = splitAbility(ability);
      const scope = authScopeOf(ctx);
      const scoped = scope?.policies as PolicyRegistryLike | undefined;
      const policy = policyFor(
        segment,
        scoped ?? installed ?? getDefaultRegistry()
      );
      const user =
        (ctx as RequestContext & { user?: User }).user ?? scope?.user ?? null;
      return decide({
        ability,
        action,
        user,
        policy,
        abilities: permissionViewOf(scope),
      }).allowed;
    },
  };
}
