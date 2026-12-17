// Ambient authorization resolution — scope user + policy lookup (M5, A1).
//
// Ambient checks (`can("posts.update")`, `authorize(...)`, `whereCan(...)`)
// read the user and policy registry from the current `runWithAuth` scope,
// falling back to the default registry when the scope carries none.

import { currentAuth, type User } from "@kwivajs/core";

import {
  permissionViewOf,
  type BaPermissionView,
} from "../authorization/bridge";
import type { Policy } from "./define-policy";
import { policyFor, type PolicyRegistryLike } from "./registry";

/** Current auth scope's user + policy registry (undefined = default registry). */
export function ambientScope(): {
  user: User | null;
  registry: PolicyRegistryLike | undefined;
} {
  const scope = currentAuth();
  return {
    user: scope?.user ?? null,
    registry: scope?.policies as PolicyRegistryLike | undefined,
  };
}

/** Resolve the ambient policy for a resource segment. */
export function ambientPolicy(segment: string): Policy<unknown> | undefined {
  const { registry } = ambientScope();
  return policyFor(segment, registry) as Policy<unknown> | undefined;
}

/** The BA-derived permission view carried on the current scope, if any. */
export function ambientPermissions(): BaPermissionView | undefined {
  return permissionViewOf(currentAuth());
}
