// definePolicy — resource-scoped authorization (M5).
//
// Const name IS the identity (no string name argument); const names must end
// with the `Policy` suffix. Pure: no request context, directly testable.
// Deny by default — unknown actions, absent users, and throwing rules all
// resolve to false (fail closed).

import type { User } from "@kwiva/core";

/** One ability check: `(user, resource) => allowed`. */
export type PolicyRule<TResource = unknown> = (
  user: User,
  resource: TResource
) => boolean;

/** A policy is the frozen rules record `definePolicy` returns. */
export type Policy<TResource = unknown> = Record<string, PolicyRule<TResource>>;

/**
 * Define a policy: `const PostPolicy = definePolicy({ view: () => true })`.
 * The returned record is frozen; check abilities with `can`/`cannot`.
 */
export function definePolicy<TResource = unknown>(
  rules: Record<string, PolicyRule<TResource>>
): Policy<TResource> {
  return Object.freeze({ ...rules });
}

/** Check an ability — false for absent users, unknown actions, and throws. */
export function can<TResource = unknown>(
  policy: Policy<TResource>,
  user: User | null | undefined,
  action: string,
  resource?: TResource
): boolean {
  if (user === null || user === undefined) return false;
  const rule = policy[action];
  if (typeof rule !== "function") return false;
  try {
    return rule(user, resource as TResource) === true;
  } catch {
    return false;
  }
}

/** Inverse of `can`. */
export function cannot<TResource = unknown>(
  policy: Policy<TResource>,
  user: User | null | undefined,
  action: string,
  resource?: TResource
): boolean {
  return !can(policy, user, action, resource);
}
