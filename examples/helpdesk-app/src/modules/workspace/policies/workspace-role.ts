import { defineGate } from "@kwivajs/auth";
import type { User } from "@kwivajs/core";

import type { Role } from "#/app/contracts";

/** Resource passed to the role gates (resolved by workspace middleware). */
export interface RoleResource {
  readonly role?: Role | string;
}

const hasRole = (
  user: User | null | undefined,
  resource: RoleResource | undefined,
  expected: Role
): boolean =>
  user != null &&
  typeof user.id === "string" &&
  resource !== undefined &&
  String(resource.role).toLowerCase() === expected;

/** OwnerGate — workspace owner only (deny when user/role is absent). */
export const OwnerGate = defineGate<RoleResource>((user, resource) =>
  hasRole(user, resource, "owner")
);

/** AgentGate — workspace owner or agent. */
export const AgentGate = defineGate<RoleResource>(
  (user, resource) =>
    hasRole(user, resource, "agent") || hasRole(user, resource, "owner")
);

/** ViewerGate — any resolved member role (owner, agent or viewer). */
export const ViewerGate = defineGate<RoleResource>((user, resource) =>
  (["owner", "agent", "viewer"] as const).some((role) =>
    hasRole(user, resource, role)
  )
);
