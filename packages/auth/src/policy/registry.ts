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
//
// Registries are app-scoped: `createAuthRuntime` installs the app's registry
// on its `AppContext` and middleware/permission checks read it from there.
// The process-global default below is deprecated and kept only for tests and
// scope-less checks.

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

  /** Number of registered segments (introspection/tests). */
  get size(): number {
    return this.policies.size;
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

/** True when `value` resolves segments (a registry or registry-like bag). */
export function isPolicyRegistry(value: unknown): value is PolicyRegistryLike {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as PolicyRegistryLike).resolve === "function"
  );
}

/**
 * Coerce a `policies` option into a registry: a registry-like object passes
 * through, a plain `{ segment: policy }` map is wrapped. Never falls back to
 * the process-global default.
 */
export function toPolicyRegistry(
  input: PolicyRegistryLike | Record<string, Policy<never>>
): PolicyRegistryLike {
  if (isPolicyRegistry(input)) return input;
  const registry = new PolicyRegistry();
  registry.register(input);
  return registry;
}

/**
 * First-answer-wins composition of registries. `undefined` when nothing was
 * provided, so callers can keep their fallback behavior.
 */
export function composeRegistries(
  ...registries: Array<PolicyRegistryLike | undefined>
): PolicyRegistryLike | undefined {
  const parts = registries.filter(
    (part): part is PolicyRegistryLike => part !== undefined
  );
  if (parts.length === 0) return undefined;
  const only = parts[0];
  if (parts.length === 1) return only;
  return {
    resolve(segment: string): Policy<never> | undefined {
      for (const part of parts) {
        const found = part.resolve(segment);
        if (found !== undefined) return found;
      }
      return undefined;
    },
  };
}

/** App state key holding the app-scoped registry. */
const APP_REGISTRY_KEY = "kwiva.auth.policyRegistry";

interface RegistryCarrier {
  state: Record<string, unknown>;
}

/** Attach the policy registry owned by one app (called at boot). */
export function installPolicyRegistry(
  app: RegistryCarrier,
  registry: PolicyRegistryLike
): void {
  app.state[APP_REGISTRY_KEY] = registry;
}

/** The app-scoped registry, if one is installed. */
export function policyRegistryOf(
  app: RegistryCarrier
): PolicyRegistryLike | undefined {
  const value = app.state[APP_REGISTRY_KEY];
  return isPolicyRegistry(value) ? value : undefined;
}

/** Detach `registry` on dispose (a newer registry is left alone). */
export function uninstallPolicyRegistry(
  app: RegistryCarrier,
  registry?: PolicyRegistryLike
): void {
  if (registry === undefined || app.state[APP_REGISTRY_KEY] !== registry)
    return;
  delete app.state[APP_REGISTRY_KEY];
}

// ---------------------------------------------------------------------------
// Deprecated process-global registry (tests and scope-less checks only).
// ---------------------------------------------------------------------------

let defaultRegistry: PolicyRegistry | undefined;

/**
 * The module-level default registry.
 * @deprecated App-scoped registries are installed by `createAuthRuntime`;
 * this global exists only for tests and checks that run outside an app scope.
 */
export function getDefaultRegistry(): PolicyRegistry {
  if (defaultRegistry === undefined) defaultRegistry = new PolicyRegistry();
  return defaultRegistry;
}

/**
 * Register segments on the default registry.
 * @deprecated Pass the registry to `createAuthRuntime`/`requireAuth` instead.
 */
export function registerPolicies(map: Record<string, Policy<never>>): void {
  getDefaultRegistry().register(map);
}

/**
 * Reset the default registry (tests).
 * @deprecated The default registry is a test fallback.
 */
export function resetDefaultRegistry(): void {
  defaultRegistry = undefined;
}

/**
 * Resolve a segment against `registry` (or the deprecated default).
 * Undefined when no policy answers for the segment.
 */
export function policyFor(
  segment: string,
  registry?: PolicyRegistryLike
): Policy<never> | undefined {
  return (registry ?? getDefaultRegistry()).resolve(segment);
}

/**
 * Coerce a `policies` option, keeping the legacy default fallback.
 * @deprecated Prefer `toPolicyRegistry` plus an explicit app-scoped fallback.
 */
export function normalizeRegistry(
  input: PolicyRegistryLike | Record<string, Policy<never>> | undefined
): PolicyRegistryLike {
  return input === undefined ? getDefaultRegistry() : toPolicyRegistry(input);
}
