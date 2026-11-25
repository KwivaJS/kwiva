// Lazy route module resolution for client-side code splitting.

import type { DiscoveredLayout } from "../pages/layout-resolution";
import type { BundledPage } from "./navigation";
import type { RouteMatchResult, RouteTree } from "../routing";

/** A generated dynamic import for a page or layout module. */
export type ModuleLoader = () => Promise<unknown>;

function pageLike(
  module: Record<string, unknown>
): BundledPage["page"] | undefined {
  for (const value of Object.values(module)) {
    if (
      typeof value === "object" &&
      value !== null &&
      (value as { kind?: unknown }).kind === "page" &&
      typeof (value as { render?: unknown }).render === "function"
    ) {
      return value as BundledPage["page"];
    }
  }
  return undefined;
}

function layoutComponent(
  module: Record<string, unknown>
): DiscoveredLayout["module"] | undefined {
  const named = module["default"] ?? module["Layout"];
  if (
    typeof named === "function" ||
    (typeof named === "object" && named !== null)
  ) {
    return { default: named };
  }
  for (const value of Object.values(module)) {
    if (typeof value === "function") return { default: value };
  }
  return undefined;
}

function layoutPath(source: string): string {
  const marker = "ui/layouts/";
  const index = source.indexOf(marker);
  if (index >= 0) return source.slice(index + marker.length);
  return source.replace(/^layouts\//, "");
}

/** Load a page and every layout in a match chain via generated import maps. */
export async function resolveModules(
  match: RouteMatchResult,
  options: {
    readonly pageModules?: Readonly<Record<string, ModuleLoader>>;
    readonly layoutModules?: Readonly<Record<string, ModuleLoader>>;
  }
): Promise<{
  readonly page?: BundledPage;
  readonly layouts: ReadonlyArray<DiscoveredLayout>;
}> {
  const leaf = match.matches.at(-1);
  const layoutEntries: DiscoveredLayout[] = [];
  for (const entry of match.matches) {
    if (entry.node.kind === "layout") {
      const load = options.layoutModules?.[entry.node.id];
      if (load === undefined) continue;
      const components = layoutComponent(
        (await load()) as Record<string, unknown>
      );
      if (components !== undefined) {
        layoutEntries.push({
          path: layoutPath(entry.node.source),
          module: components,
        });
      }
    }
  }
  const load =
    leaf === undefined ? undefined : options.pageModules?.[leaf.node.id];
  const loaded = load === undefined ? undefined : await load();
  const page =
    loaded === undefined
      ? undefined
      : pageLike(loaded as Record<string, unknown>);
  return {
    ...(page !== undefined
      ? { page: { id: leaf?.node.id ?? "", pattern: match.pattern, page } }
      : {}),
    layouts: layoutEntries,
  };
}
