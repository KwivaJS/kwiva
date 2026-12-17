// Page registry — discovered units → route patterns (M4, batch 4.2).
//
// `pagesFromRegistry(units)` resolves each discovered unit to its effective
// pattern (explicit path wins, else the derived route — ADR-0014) and
// rejects duplicates. Pure (no filesystem imports, no engines): safe to bundle
// for the browser. Server wiring (`createPagesController`) and layout
// discovery live in `./server` (Bun-native server-only, under the
// `@kwivajs/ui/server` subpath).

import type { Page } from "./define-page";

/** One page bound to its effective route pattern. */
export interface DiscoveredPage {
  /** Export const name (`PostsIndexPage`) or `additive:N`. */
  readonly name: string;
  /** Source file (or `<additive>`). */
  readonly source: string;
  /** Effective route pattern (`/posts/:id`). */
  readonly pattern: string;
  readonly page: Page<Record<string, unknown>>;
}

/** A registry unit carrying a page (shape of core's `RegisteredUnit`). */
export interface PageUnit {
  readonly name: string;
  readonly source: string;
  readonly unit: unknown;
  readonly route?: string;
}

function isPageLike(value: unknown): value is Page<Record<string, unknown>> {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "page" &&
    typeof (value as { render?: unknown }).render === "function"
  );
}

/**
 * Resolve discovered units to pages. Throws on page-likes without a
 * pattern (additive pages must pass an explicit path) and on duplicate
 * patterns (a duplicate route is a bug, ADR-0014).
 */
export function pagesFromRegistry(
  units: ReadonlyArray<PageUnit>
): DiscoveredPage[] {
  const pages: DiscoveredPage[] = [];
  const seen = new Map<string, string>();
  for (const unit of units) {
    if (!isPageLike(unit.unit)) continue;
    const pattern = unit.unit.path ?? unit.route;
    if (pattern === undefined || pattern === "") {
      throw new Error(
        `page "${unit.name}" (${unit.source}) has no route — additive pages must pass an explicit path to definePage()`
      );
    }
    const clash = seen.get(pattern);
    if (clash !== undefined) {
      throw new Error(
        `duplicate page pattern "${pattern}" (${clash} vs ${unit.name})`
      );
    }
    seen.set(pattern, unit.name);
    pages.push({
      name: unit.name,
      source: unit.source,
      pattern,
      page: unit.unit,
    });
  }
  return pages;
}
