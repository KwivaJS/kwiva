// authorize + whereCan — enforcement helpers (M5, A1).
//
// `authorize` is the throwing counterpart of `can`: seeders, tasks, and
// services call `await authorize("posts.update", post)` and handle the
// `ForbiddenError` (the pipeline maps it to the standard 403 response).
// `whereCan` scopes a result set by a policy (query-level filtering applied
// per row — the data layer cannot depend on auth, so filtering is pure).

import { currentAuth, ForbiddenError, type User } from "@kwiva/core";

import { can, splitAbility, type Policy } from "./define-policy";
import { policyFor, type PolicyRegistryLike } from "./policy-registry";
import { checkGate, type Gate } from "./define-gate";

/**
 * Enforce an ability — throws `ForbiddenError` on denial.
 *
 * Ambient: `authorize("posts.update", post)` (registry + user from scope).
 * Explicit: `authorize(PostPolicy, user, "update", post)`.
 */
export function authorize(ability: string, resource?: unknown): void;
export function authorize<TResource = unknown>(
  policy: Policy<TResource>,
  user: User | null | undefined,
  action: string,
  resource?: TResource
): void;
export function authorize(
  first: Policy<unknown> | string,
  second?: unknown,
  third?: string,
  fourth?: unknown
): void {
  const allowed =
    typeof first === "string"
      ? can(first, second)
      : can(
          first as Policy<unknown>,
          second as User | null | undefined,
          third as string,
          fourth
        );
  if (!allowed) {
    throw new ForbiddenError(
      typeof first === "string"
        ? `Forbidden: missing ability "${first}"`
        : `Forbidden: missing ability "${String(third)}"`
    );
  }
}

/**
 * Enforce a gate — throws `ForbiddenError` unless the check passes.
 * Gates are referenced by const (no registry): `authorizeGate(onlyEditors,
 * user)`.
 */
export function authorizeGate<TResource = unknown>(
  gate: Gate<TResource>,
  user: User | null | undefined,
  resource?: TResource
): void {
  if (!checkGate(gate, user, resource)) {
    throw new ForbiddenError("Forbidden: gate denied");
  }
}

/**
 * Scope rows by an ability — returns the rows the user may act on.
 *
 * Ambient: `whereCan("posts.update", rows)`.
 * Explicit: `whereCan(PostPolicy, user, "update", rows)`.
 */
export function whereCan<TResource>(
  ability: string,
  rows: ReadonlyArray<TResource>
): TResource[];
export function whereCan<TResource>(
  policy: Policy<TResource>,
  user: User | null | undefined,
  action: string,
  rows: ReadonlyArray<TResource>
): TResource[];
export function whereCan<TResource>(
  first: Policy<TResource> | string,
  second: ReadonlyArray<TResource> | (User | null | undefined),
  third?: string | ReadonlyArray<TResource>,
  fourth?: ReadonlyArray<TResource>
): TResource[] {
  if (typeof first === "string") {
    const rows = second as ReadonlyArray<TResource>;
    const { segment, action } = splitAbility(first);
    const scope = currentAuth();
    const user = scope?.user ?? null;
    const registry = scope?.policies as PolicyRegistryLike | undefined;
    const policy = policyFor(segment, registry ?? undefined);
    if (policy === undefined) return [];
    return rows.filter((row) =>
      can(policy as Policy<TResource>, user, action, row)
    );
  }
  const policy = first as Policy<TResource>;
  const user = second as User | null | undefined;
  const action = third as string;
  const rows = fourth as ReadonlyArray<TResource>;
  return rows.filter((row) => can(policy, user, action, row));
}
