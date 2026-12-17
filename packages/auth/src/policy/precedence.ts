// One authorization precedence for every surface (HTTP route permission,
// MCP ambient checks, panel row actions):
//
//   before hook -> explicit policy rule -> ability map -> deny
//
// `before` may return true/false/null: a boolean is final, null falls through.
// A defined rule is final too (true allows, false denies) so a row-level policy
// can never be widened by a role grant. The ability map answers only when the
// policy has no rule for the action. Throwing hooks/rules deny (fail closed),
// and non-boolean results are treated as a denial.

import type { User } from "@kwivajs/core";

import type { Policy } from "./define-policy";

/** An ability source: the BA-derived view, a role map or token scopes. */
export interface AbilitySource {
  allows(ability: string): boolean;
}

/** Inputs for one precedence decision. */
export interface AuthorizationInput<TResource = unknown> {
  /** Full ability name: `{resource}.{action}`. */
  ability: string;
  /** Action segment; defaults to the suffix after the first dot. */
  action?: string;
  user: User | null | undefined;
  /** Row-aware policy answering for the resource segment, if any. */
  policy?: Policy<TResource> | undefined;
  /** Role/statement-derived abilities consulted after the policy. */
  abilities?: AbilitySource | undefined;
  resource?: TResource;
}

/** Which precedence step decided (observability + tests). */
export type AuthorizationSource = "before" | "policy" | "ability" | "deny";

/** One decision: allowed or not, and the step that decided. */
export interface AuthorizationDecision {
  allowed: boolean;
  source: AuthorizationSource;
}

const DENY: AuthorizationDecision = { allowed: false, source: "deny" };

function actionOf<TResource>(input: AuthorizationInput<TResource>): string {
  if (input.action !== undefined) return input.action;
  const dot = input.ability.indexOf(".");
  return dot === -1 ? input.ability : input.ability.slice(dot + 1);
}

function fromBefore<TResource>(
  input: AuthorizationInput<TResource>
): AuthorizationDecision | undefined {
  const before = input.policy?.before;
  if (typeof before !== "function") return undefined;
  try {
    const verdict = before(input.user, input.resource);
    if (verdict === true) return { allowed: true, source: "before" };
    if (verdict === false) return { allowed: false, source: "before" };
    return undefined;
  } catch {
    return { allowed: false, source: "before" };
  }
}

function fromRule<TResource>(
  input: AuthorizationInput<TResource>,
  action: string
): AuthorizationDecision | undefined {
  const rule = input.policy?.[action];
  if (typeof rule !== "function") return undefined;
  try {
    const verdict = rule(input.user as User, input.resource as TResource);
    return verdict === true
      ? { allowed: true, source: "policy" }
      : { allowed: false, source: "policy" };
  } catch {
    return { allowed: false, source: "policy" };
  }
}

function fromAbilities<TResource>(
  input: AuthorizationInput<TResource>
): AuthorizationDecision | undefined {
  if (input.abilities === undefined) return undefined;
  try {
    return input.abilities.allows(input.ability)
      ? { allowed: true, source: "ability" }
      : DENY;
  } catch {
    return DENY;
  }
}

/** Decide one ability check through the shared precedence. */
export function decide<TResource = unknown>(
  input: AuthorizationInput<TResource>
): AuthorizationDecision {
  const action = actionOf(input);
  // Reserved key: `before` is a hook, never an ability.
  if (action === "before") return DENY;
  return (
    fromBefore(input) ?? fromRule(input, action) ?? fromAbilities(input) ?? DENY
  );
}

/** Boolean convenience over `decide`. */
export function evaluate<TResource = unknown>(
  input: AuthorizationInput<TResource>
): boolean {
  return decide(input).allowed;
}
