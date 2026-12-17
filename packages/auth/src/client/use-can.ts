// useCan — client-side ability checks (M5, A1).
//
// Resource-specific checks stay server-side (`load` computes booleans and
// passes them as page props); `useCan` reads the seeded map. Sources, in
// precedence order: explicit `abilities` prop → React context (seeded by the
// page provider in `@kwivajs/ui`, M4) → the ambient module map
// (`setAmbientAbilities`, SSR/tests) → false.
//
// `react` is a peer-only dependency here (never bundled by the framework).

import {
  createContext,
  createElement,
  useContext,
  type ReactNode,
} from "react";

/** Ability name → granted. */
export type AbilityMap = Record<string, boolean>;

const AbilitiesContext = createContext<AbilityMap | null>(null);

let ambientAbilities: AbilityMap = {};

/** Seed the ambient ability map (SSR/tests; pages seed via context). */
export function setAmbientAbilities(abilities: AbilityMap): void {
  ambientAbilities = { ...abilities };
}

/** Read the ambient ability map (tests). */
export function getAmbientAbilities(): AbilityMap {
  return { ...ambientAbilities };
}

/** Provide abilities to `useCan` below (used by the page provider). */
export function AbilitiesProvider({
  abilities,
  children,
}: {
  abilities: AbilityMap;
  children: ReactNode;
}): ReturnType<typeof createElement> {
  return createElement(
    AbilitiesContext.Provider,
    { value: abilities },
    children
  );
}

/**
 * Check a seeded ability: `useCan("posts.publish")`.
 * Unseeded abilities read as false (fail closed).
 */
export function useCan(ability: string, abilities?: AbilityMap): boolean {
  const fromContext = useContext(AbilitiesContext);
  if (abilities !== undefined) return abilities[ability] === true;
  if (fromContext !== null) return fromContext[ability] === true;
  return ambientAbilities[ability] === true;
}
