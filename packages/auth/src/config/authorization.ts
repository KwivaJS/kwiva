// AuthZ config: Kwiva policies plus the Better Auth admin/org bridge.
//
// Role/ACL truth comes from the BA admin/organization plugins; record-level
// decisions stay in Kwiva policies (`definePolicy`).

import type { Policy } from "../policy/define-policy";
import type { PolicyRegistryLike } from "../policy/registry";

/** Ability -> BA resource/action mapping used by the authorization bridge. */
export interface AuthAbilityMapping {
  resource: string;
  actions: string[];
  scope?: "user" | "organization";
}

/** AuthZ config: Kwiva policies plus the BA admin/org bridge. */
export interface AuthAuthorizationConfig {
  /** Source of role/ACL truth. */
  provider?: "admin" | "organization" | "both";
  /** Ability name -> BA resource/action mapping. */
  abilities?: Record<string, AuthAbilityMapping>;
  /** Role -> BA statements (`{ resource: [actions] }`). */
  roles?: Record<string, Record<string, string[]>>;
  /** Role granted to new users (admin plugin). */
  defaultRole?: string;
  /** Admin user ids bootstrapped by the admin plugin. */
  adminUserIds?: string[];
  /** Organization plugin toggles. */
  organization?: {
    creatorRole?: string;
    dynamicAccessControl?: {
      enabled: boolean;
      maximumRolesPerOrganization?: number;
    };
  };
  /** Explicit Kwiva policies remain row-aware. */
  policies?: PolicyRegistryLike | Record<string, Policy<never>>;
}
