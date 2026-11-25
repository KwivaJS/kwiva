// Install the HTTP permission seam on an AppContext. Keeping the checker here
// lets @kwiva/http enforce `route.permission` without depending on @kwiva/auth.

import type { AppContext, RequestContext, User } from "@kwiva/core";

import { checkExplicit, splitAbility } from "./dispatch";
import { getDefaultRegistry, policyFor } from "./registry";

/** Install a checker that resolves abilities from the policy registry. */
export function installPermissionChecker(app: AppContext): void {
  app.permissions = {
    can: (ctx: RequestContext, ability: string): boolean => {
      const { segment, action } = splitAbility(ability);
      const policy = policyFor(segment, getDefaultRegistry());
      if (policy === undefined) return false;
      const user = (ctx as RequestContext & { user?: User }).user ?? null;
      return checkExplicit(policy, user, action);
    },
  };
}
