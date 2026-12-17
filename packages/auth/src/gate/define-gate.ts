// defineGate — one-off composable ability checks (M5, A1).
//
// Const name IS the identity (no string name argument); const names must end
// with the `Gate` suffix. Gates are single-purpose checks that do not warrant
// a full policy file (`onlyEditors`, `tenantOwner`, …). Pure: no request
// context, directly testable. Deny by default — non-true results and throwing
// checks resolve to false (fail closed).
//
// Unlike policies, gates receive the user possibly-absent (`User | null |
// undefined`): a gate that returns true for absent users is a guest gate.
// Throwing on a null dereference still resolves to false, so gates that
// assume a user stay fail-closed without extra code.

import type { User } from "@kwivajs/core";

/** One gate check: `(user, resource?) => allowed`. */
export type GateCheck<TResource = unknown> = (
  user: User | null | undefined,
  resource?: TResource
) => boolean;

/**
 * A defined gate: the check function branded with `kind: "gate"` (frozen).
 * The brand lets `policiesFromModules` tell gates apart from policies.
 */
export interface Gate<TResource = unknown> {
  (user: User | null | undefined, resource?: TResource): boolean;
  readonly kind: "gate";
}

/**
 * Define a gate: `const onlyEditors = defineGate((user) => …)`.
 * The returned function is frozen; check it with `checkGate` / enforce it
 * with `authorizeGate`.
 */
export function defineGate<TResource = unknown>(
  check: GateCheck<TResource>
): Gate<TResource> {
  if (typeof check !== "function") {
    throw new TypeError("defineGate requires a check function");
  }
  return Object.freeze(
    Object.assign(check, { kind: "gate" as const })
  ) as Gate<TResource>;
}

/** Run a gate — false for non-true results and throwing checks. */
export function checkGate<TResource = unknown>(
  gate: Gate<TResource>,
  user: User | null | undefined,
  resource?: TResource
): boolean {
  try {
    return gate(user, resource) === true;
  } catch {
    return false;
  }
}
