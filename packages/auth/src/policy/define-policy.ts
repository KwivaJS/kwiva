// definePolicy — resource-scoped authorization (M5, A1).
//
// Const name IS the identity (no string name argument); const names must end
// with the `Policy` suffix. Pure: no request context, directly testable.
//
// Deny by default — unknown actions and throwing rules resolve to false
// (fail closed). Absent users are passed through to the rule (Laravel's
// `?User` model): guest-aware rules decide, e.g.
// `(user) => user === null || user.id === post.authorId`. The `before` hook
// runs first and may short-circuit (super-admin bypass); `null` falls
// through to the rule.
//
// Check abilities with `can`/`cannot` (explicit or ambient) from `dispatch`.

import type { User } from "@kwivajs/core";

/** One ability check: `(user, resource) => allowed`. */
export type PolicyRule<TResource = unknown> = (
  user: User,
  resource: TResource
) => boolean;

/**
 * Runs before every rule. Return `true`/`false` to short-circuit, `null` to
 * fall through to the rule (super-admin bypass lives here).
 */
export type PolicyBeforeHook<TResource = unknown> = (
  user: User | null | undefined,
  resource?: TResource
) => boolean | null;

/** A policy is the frozen rules record `definePolicy` returns. */
export interface Policy<TResource = unknown> {
  [action: string]:
    PolicyRule<TResource> | PolicyBeforeHook<TResource> | undefined;
  /** Reserved: runs before every rule (`null` falls through to the rule). */
  before?: PolicyBeforeHook<TResource>;
}

/** Options accepted by `definePolicy` (additive second argument). */
export interface DefinePolicyOptions<TResource = unknown> {
  before?: PolicyBeforeHook<TResource>;
  /** Optional BA resource/action mapping for the authorization bridge. */
  ba?: { resource: string; actions: string[]; scope?: "user" | "organization" };
}

const baMappings = new WeakMap<object, DefinePolicyOptions["ba"]>();

/** Read the BA mapping attached by `definePolicy`, if any. */
export function policyBa(
  policy: Policy<unknown>
): DefinePolicyOptions["ba"] | undefined {
  return baMappings.get(policy as object);
}

/**
 * Define a policy: `const PostPolicy = definePolicy({ view: () => true })`.
 * The returned record is frozen; check abilities with `can`/`cannot`.
 */
export function definePolicy<TResource = unknown>(
  rules: Record<string, PolicyRule<TResource>>,
  options: DefinePolicyOptions<TResource> = {}
): Policy<TResource> {
  if (options.before !== undefined && typeof options.before !== "function") {
    throw new TypeError("definePolicy `before` must be a function");
  }
  const policy = Object.freeze({
    ...rules,
    ...(options.before !== undefined ? { before: options.before } : {}),
  });
  if (options.ba !== undefined) baMappings.set(policy, options.ba);
  return policy;
}
