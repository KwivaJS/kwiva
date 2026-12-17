// Ability dispatch — the shared explicit/ambient check routing (M5, A1).
//
// `can`/`cannot` accept two call styles:
// - Explicit: `can(PostPolicy, user, "update", post)` — policy object first.
// - Ambient: `can("posts.update", post)` — resolves the policy from the
//   ambient registry (`runWithAuth` scope, else the default registry) and
//   the user from the ambient auth scope. Reserved key: no ability may be
//   named `before`.

import type { User } from "@kwivajs/core";

import { ambientPermissions, ambientPolicy, ambientScope } from "./ambient";
import type { Policy } from "./define-policy";
import { decide } from "./precedence";

/** Split `"posts.update"` into `{ segment: "posts", action: "update" }`. */
export function splitAbility(ability: string): {
  segment: string;
  action: string;
} {
  const dot = ability.indexOf(".");
  if (dot === -1) {
    throw new TypeError(
      `invalid ability "${ability}" — expected "{resource}.{action}"`
    );
  }
  return {
    segment: ability.slice(0, dot),
    action: ability.slice(dot + 1),
  };
}

/**
 * Explicit check: policy object + user + action (deny by default).
 * Runs the shared precedence with no ability source.
 */
export function checkExplicit<TResource = unknown>(
  policy: Policy<TResource>,
  user: User | null | undefined,
  action: string,
  resource?: TResource
): boolean {
  return decide({ ability: action, action, user, policy, resource }).allowed;
}

/**
 * Ambient check: policy from the scope/default registry, user and ability
 * map from the ambient scope — the same precedence as HTTP and panel.
 */
export function checkAmbient(ability: string, resource?: unknown): boolean {
  const { segment, action } = splitAbility(ability);
  const { user } = ambientScope();
  return decide({
    ability,
    action,
    user,
    policy: ambientPolicy(segment),
    abilities: ambientPermissions(),
    resource,
  }).allowed;
}

/**
 * Check an ability — false for unknown actions and throwing rules.
 *
 * Explicit: `can(PostPolicy, user, "update", post)`.
 * Ambient: `can("posts.update", post)` (registry + user from scope).
 */
export function can<TResource = unknown>(
  policy: Policy<TResource>,
  user: User | null | undefined,
  action: string,
  resource?: TResource
): boolean;
export function can(ability: string, resource?: unknown): boolean;
export function can(
  first: Policy<unknown> | string,
  second?: unknown,
  third?: string,
  fourth?: unknown
): boolean {
  if (typeof first === "string") return checkAmbient(first, second);
  return checkExplicit(
    first as Policy<unknown>,
    second as User | null | undefined,
    third as string,
    fourth
  );
}

/** Inverse of `can` (same two call styles). */
export function cannot<TResource = unknown>(
  policy: Policy<TResource>,
  user: User | null | undefined,
  action: string,
  resource?: TResource
): boolean;
export function cannot(ability: string, resource?: unknown): boolean;
export function cannot(
  first: Policy<unknown> | string,
  second?: unknown,
  third?: string,
  fourth?: unknown
): boolean {
  if (typeof first === "string") return !checkAmbient(first, second);
  return !checkExplicit(
    first as Policy<unknown>,
    second as User | null | undefined,
    third as string,
    fourth
  );
}
