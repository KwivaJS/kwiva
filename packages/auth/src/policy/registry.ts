// Policy registry — resource segment → policy resolution (M5, A1).
//
// Abilities are named `{resource}.{action}` (`11-server.md#ability-naming`).
// The registry maps the resource segment to its policy: `PostPolicy` answers
// for `post`/`posts`. Registration is explicit (`registerPolicies`) or
// derived from discovered modules (`policiesFromModules`, which reads the
// exported const names — the const IS the identity, ADR-0009).
//
// Lookup is plural-tolerant without the `pluralize` engine (sealed to
// data/cli): candidates are the lowercased segment, ± a trailing `s`, and a
// `ies`→`y` fold. Exotic names register explicitly.

import type { Gate } from "../gate/define-gate";
import type { Policy } from "./define-policy";

/** Structural view of a registry (scope bags and the default registry). */
export interface PolicyRegistryLike {
  resolve(segment: string): Policy<never> | undefined;
}

/** A registry of resource segments to policies. */
export class PolicyRegistry implements PolicyRegistryLike {
  private readonly policies = new Map<string, Policy<never>>();

  /** Register segments explicitly (`{ posts: PostPolicy }`). */
  register(map: Record<string, Policy<never>>): void {
    for (const [segment, policy] of Object.entries(map)) {
      this.policies.set(segment.toLowerCase(), policy);
    }
  }

  /** Register every `*Policy` export of the given modules. */
  registerModules(modules: Array<Record<string, unknown>>): void {
    const { policies } = policiesFromModules(modules);
    this.register(policies);
  }

  /** Resolve a segment (plural-tolerant); undefined when unknown. */
  resolve(segment: string): Policy<never> | undefined {
    for (const candidate of segmentCandidates(segment)) {
      const found = this.policies.get(candidate);
      if (found !== undefined) return found;
    }
    return undefined;
  }
}

/** Lowercased lookup candidates for a segment. */
export function segmentCandidates(segment: string): string[] {
  const lower = segment.toLowerCase();
  const candidates = [lower];
  if (lower.endsWith("ies") && lower.length > 3) {
    candidates.push(`${lower.slice(0, -3)}y`);
  }
  if (lower.endsWith("s") && lower.length > 1) {
    candidates.push(lower.slice(0, -1));
  } else {
    candidates.push(`${lower}s`);
  }
  return [...new Set(candidates)];
}

function isPolicyLike(value: unknown): value is Policy<never> {
  if (typeof value !== "object" || value === null) return false;
  return Object.values(value).every(
    (rule) => typeof rule === "function" || rule === undefined
  );
}

function isGateLike(value: unknown): value is Gate {
  return (
    typeof value === "function" && (value as { kind?: unknown }).kind === "gate"
  );
}

/** Policies + gates derived from module exports (`*Policy` / `*Gate`). */
export interface DiscoveredAbilities {
  policies: Record<string, Policy<never>>;
  gates: Record<string, Gate>;
}

/**
 * Derive `{resource} → policy` from module exports by const name:
 * `PostPolicy` → `post`. Exports not ending in `Policy`/`Gate` are skipped
 * (naming convention, ADR-0009).
 */
export function policiesFromModules(
  modules: Array<Record<string, unknown>>
): DiscoveredAbilities {
  const policies: Record<string, Policy<never>> = {};
  const gates: Record<string, Gate> = {};
  for (const mod of modules) {
    for (const [name, unit] of Object.entries(mod)) {
      if (name.endsWith("Policy") && isPolicyLike(unit)) {
        policies[name.slice(0, -"Policy".length).toLowerCase()] =
          unit as Policy<never>;
      } else if (name.endsWith("Gate") && isGateLike(unit)) {
        gates[name.slice(0, -"Gate".length).toLowerCase()] = unit;
      }
    }
  }
  return { policies, gates };
}

let defaultRegistry: PolicyRegistry | undefined;

/** The module-level default registry (tests + scope-less checks). */
export function getDefaultRegistry(): PolicyRegistry {
  if (defaultRegistry === undefined) defaultRegistry = new PolicyRegistry();
  return defaultRegistry;
}

/** Register segments on the default registry. */
export function registerPolicies(map: Record<string, Policy<never>>): void {
  getDefaultRegistry().register(map);
}

/** Reset the default registry (tests). */
export function resetDefaultRegistry(): void {
  defaultRegistry = undefined;
}

/**
 * Resolve a segment against `registry` (or the default registry).
 * Undefined when no policy answers for the segment.
 */
export function policyFor(
  segment: string,
  registry?: PolicyRegistryLike
): Policy<never> | undefined {
  return (registry ?? getDefaultRegistry()).resolve(segment);
}

/**
 * Coerce a `policies` option into a `PolicyRegistryLike`: a registry-like
 * object passes through, a plain `{ segment: policy }` map is wrapped, and
 * `undefined` falls back to the default registry. Shared by `requireAuth`
 * and `guestOnly`.
 */
export function normalizeRegistry(
  input: PolicyRegistryLike | Record<string, Policy<never>> | undefined
): PolicyRegistryLike {
  if (input === undefined) return getDefaultRegistry();
  if (
    typeof input === "object" &&
    input !== null &&
    typeof (input as PolicyRegistryLike).resolve === "function"
  ) {
    return input as PolicyRegistryLike;
  }
  const registry = new PolicyRegistry();
  registry.register(input as Record<string, Policy<never>>);
  return registry;
}
