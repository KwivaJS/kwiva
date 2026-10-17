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
// Two call styles:
// - Explicit: `can(PostPolicy, user, "update", post)` — policy object first.
// - Ambient: `can("posts.update", post)` — resolves the policy from the
//   ambient registry (`runWithAuth` scope, else the default registry) and
//   the user from the ambient auth scope. Reserved key: no ability may be
//   named `before`.

import { currentAuth } from "@kwiva/core";
import type { User } from "@kwiva/core";

import { policyFor, type PolicyRegistryLike } from "./policy-registry";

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
  return Object.freeze({
    ...rules,
    ...(options.before !== undefined ? { before: options.before } : {}),
  });
}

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

function checkExplicit<TResource = unknown>(
  policy: Policy<TResource>,
  user: User | null | undefined,
  action: string,
  resource?: TResource
): boolean {
  if (action === "before") return false;
  const before = policy.before;
  if (typeof before === "function") {
    try {
      const verdict = before(user, resource);
      if (verdict !== null && verdict !== undefined) return verdict === true;
    } catch {
      return false;
    }
  }
  const rule = policy[action];
  if (typeof rule !== "function") return false;
  try {
    return rule(user as User, resource as TResource) === true;
  } catch {
    return false;
  }
}

/** Ambient check: policy from the scope/default registry, user from scope. */
function checkAmbient(ability: string, resource?: unknown): boolean {
  const { segment, action } = splitAbility(ability);
  const scope = currentAuth();
  const user = scope?.user ?? null;
  const registry = (scope?.policies as PolicyRegistryLike | undefined) ?? null;
  const policy = policyFor(segment, registry ?? undefined);
  if (policy === undefined) return false;
  return checkExplicit(policy as Policy<unknown>, user, action, resource);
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

/**
 * Inverse of `can` (same two call styles).
 */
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
