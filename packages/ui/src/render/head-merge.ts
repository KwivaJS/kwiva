// Layout head aggregation for the route renderer.
//
// A layout module may export `head` (static object). The page head wins for
// title/canonical/robots; layout meta tags are collected root → deepest and
// the page's own meta entries come last.

import type { DiscoveredLayout } from "../pages/layout-resolution";
import type { PageHead } from "../pages/define-page";

/** Merge layout head exports under the page's resolved head. */
export function mergeHead(
  layouts: readonly DiscoveredLayout[],
  pageHead: PageHead
): PageHead {
  const head: PageHead = { ...pageHead };
  const extra: Array<{
    readonly name?: string;
    readonly property?: string;
    readonly content: string;
  }> = [];
  for (const layout of layouts) {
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
  if (extra.length > 0) head.meta = extra;
  return head;
}
