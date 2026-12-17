// Resource identity, slugs and conflict policy (Panel plan §0.2).

// Local snake-case transform: keeps browser-reachable Panel helpers on core
// subpaths (the root barrel re-exports Bun filesystem helpers).
function snake(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toLowerCase();
}

export const CONFLICT_POLICIES = [
  "curated-wins-redirect-generated",
  "suppress-generated",
  "coexist",
] as const;

export type ConflictPolicy = (typeof CONFLICT_POLICIES)[number];

/**
 * Default resource slug matches the auto-REST segment. The bound table name is
 * already the pluralized snake-case segment; fall back to the model name.
 */
export function resourceSlug(model: {
  readonly name: string;
  readonly table?: string;
}): string {
  return model.table ?? snake(model.name);
}

export function resolveConflict(
  policy: ConflictPolicy,
  curated: readonly string[],
  generated: readonly string[]
): {
  readonly rendered: readonly string[];
  readonly redirected: readonly string[];
  readonly suppressed: readonly string[];
} {
  const curatedSet = new Set(curated);
  if (policy === "coexist") {
    return {
      rendered: [...new Set([...curated, ...generated])],
      redirected: [],
      suppressed: [],
    };
  }
  if (policy === "suppress-generated") {
    return {
      rendered: curated,
      redirected: [],
      suppressed: generated.filter((key) => !curatedSet.has(key)),
    };
  }
  return {
    rendered: curated,
    redirected: generated.filter((key) => curatedSet.has(key)),
    suppressed: [],
  };
}
