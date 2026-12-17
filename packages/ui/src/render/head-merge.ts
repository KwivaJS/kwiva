// Layout head aggregation for the route renderer.
//
// A layout module may export `head` (static object). Only layouts matched by
// the request pathname participate: `layouts/admin.tsx` never leaks its meta
// tags onto `/posts`. The page head wins for title/canonical/robots; layout
// meta tags are collected root → deepest and the page's own meta entries come
// last.

import type {
  DiscoveredLayout,
  ResolvedLayout,
} from "../pages/layout-resolution";
import { resolveLayouts } from "../pages/layout-resolution";
import type { PageHead } from "../pages/define-page";

/** Merge head exports of the layouts matched by `pathname` under the page head. */
export function mergeHead(
  layouts: readonly DiscoveredLayout[],
  pageHead: PageHead,
  pathname: string,
  resolved?: ReadonlyArray<ResolvedLayout>
): PageHead {
  const head: PageHead = { ...pageHead };
  const extra: Array<{
    readonly name?: string;
    readonly property?: string;
    readonly content: string;
  }> = [];
  for (const layout of matchedLayouts(layouts, pathname, resolved)) {
    const value = layout.module["head"];
    if (value === undefined || value === null || typeof value !== "object")
      continue;
    const candidate = value as PageHead;
    if (head.title === undefined && candidate.title !== undefined)
      head.title = candidate.title;
    if (head.canonical === undefined && candidate.canonical !== undefined)
      head.canonical = candidate.canonical;
    if (head.robots === undefined && candidate.robots !== undefined)
      head.robots = candidate.robots;
    if (candidate.meta !== undefined) extra.push(...candidate.meta);
  }
  if (head.meta !== undefined) extra.push(...head.meta);
  if (extra.length > 0) head.meta = dedupeMeta(extra);
  return head;
}

/**
 * Collapse duplicate meta entries by `name`/`property`, last one wins at the
 * first occurrence's position. Entries without an identity key are kept.
 */
function dedupeMeta(
  entries: NonNullable<PageHead["meta"]>
): NonNullable<PageHead["meta"]> {
  const out: Array<{
    readonly name?: string;
    readonly property?: string;
    readonly content: string;
  }> = [];
  const positions = new Map<string, number>();
  for (const entry of entries) {
    const key =
      entry.name !== undefined
        ? `name:${entry.name}`
        : entry.property !== undefined
          ? `property:${entry.property}`
          : undefined;
    if (key === undefined) {
      out.push(entry);
      continue;
    }
    const at = positions.get(key);
    if (at === undefined) {
      positions.set(key, out.length);
      out.push(entry);
    } else {
      out[at] = entry;
    }
  }
  return out;
}

/** Discovered layouts in scope for `pathname`, root first. */
function matchedLayouts(
  layouts: readonly DiscoveredLayout[],
  pathname: string,
  resolved?: ReadonlyArray<ResolvedLayout>
): DiscoveredLayout[] {
  const byPath = new Map(layouts.map((layout) => [layout.path, layout]));
  const matched: DiscoveredLayout[] = [];
  for (const layout of resolved ?? resolveLayouts(pathname, layouts)) {
    const discovered = byPath.get(layout.path);
    if (discovered !== undefined) matched.push(discovered);
  }
  return matched;
}
