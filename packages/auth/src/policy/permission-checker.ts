// Install the HTTP permission seam on an AppContext. Keeping the checker here
// lets @kwiva/http enforce `route.permission` without depending on @kwiva/auth.
//
// Composition mirrors ambient checks: an explicit Kwiva policy answers first
// (row-aware rules stay in Kwiva), then the BA-derived permission view, then
// deny.

import {
  authScopeOf,
  type AppContext,
  type RequestContext,
  type User,
} from "@kwiva/core";

import { permissionViewOf } from "../authorization/bridge";
import { checkExplicit, splitAbility } from "./dispatch";
import {
  getDefaultRegistry,
  policyFor,
  type PolicyRegistryLike,
} from "./registry";

/** Install a checker that resolves abilities from policies and BA ACL. */
export function installPermissionChecker(app: AppContext): void {
  app.permissions = {
    can: (ctx: RequestContext, ability: string): boolean => {
      const { segment, action } = splitAbility(ability);
      const scope = authScopeOf(ctx);
      const registry =
        (scope?.policies as PolicyRegistryLike | undefined) ??
        getDefaultRegistry();
      const policy = policyFor(segment, registry);
      const user =
        (ctx as RequestContext & { user?: User }).user ?? scope?.user ?? null;
      if (policy !== undefined) return checkExplicit(policy, user, action);
      return permissionViewOf(scope)?.allows(ability) === true;
    },
  };
}
