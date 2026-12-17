// Layout loader data for the SSR route pipeline.
//
// Layouts are plain modules under `src/ui/layouts/`; a layout may export
// `load(ctx)` beside its component. The matched chain runs its loaders in
// parallel after page middleware/search validation and before the page
// `load`, so a page can read `ctx.layoutData[path]` (e.g. a tenant resolved
// by the admin layout). Control-flow throws (redirect/notFound) propagate
// to the page renderer's existing handler.

import type { HttpContext } from "@kwivajs/http";

import {
  layoutLoader,
  resolveLayouts,
  type DiscoveredLayout,
  type LayoutLoad,
  type ResolvedLayout,
} from "../pages/layout-resolution";

/** Per-layout results keyed by discovered layout path. */
export type LayoutData = Readonly<Record<string, Record<string, unknown>>>;

interface LoaderEntry {
  readonly path: string;
  readonly load: LayoutLoad;
}

/**
 * Run the matched layout chain's loaders in parallel. Returns `undefined`
 * when no layout in scope declares a `load`. Pass `resolved` when the caller
 * already resolved the chain for this request (one resolution per request).
 */
export async function loadLayoutData(
  ctx: HttpContext,
  layouts: ReadonlyArray<DiscoveredLayout> | undefined,
  pathname: string,
  resolved?: ReadonlyArray<ResolvedLayout>
): Promise<LayoutData | undefined> {
  if (layouts === undefined || layouts.length === 0) return undefined;
  const byPath = new Map(layouts.map((layout) => [layout.path, layout]));
  const entries: LoaderEntry[] = [];
  for (const layout of resolved ?? resolveLayouts(pathname, layouts)) {
    const discovered = byPath.get(layout.path);
    const load =
      discovered === undefined ? undefined : layoutLoader(discovered.module);
    if (load !== undefined) entries.push({ path: layout.path, load });
  }
  if (entries.length === 0) return undefined;
  const results = await Promise.all(
    entries.map(async ({ path, load }) => [path, await load(ctx)] as const)
  );
  return Object.fromEntries(results);
}
