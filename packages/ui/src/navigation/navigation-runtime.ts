// Visit + router construction for one navigated tree.
//
// Kept out of `hydration.ts` (file/function budget): the component owns React
// state, this hook owns the imperative navigation runtime derived from it.

import { useCallback, useMemo } from "react";

import type { RouteTree } from "../routing";
import { createRouter } from "./create-router";
import type {
  BundledPage,
  PageState,
  RouteBlocker,
  Router,
  RouterEvents,
} from "./navigation";
import { pathnameOf, resolvePage } from "./navigation";
import { createVisit, type VisitFunction } from "./visit";

function staleTimeFor(
  url: string,
  pages: ReadonlyArray<BundledPage>,
  tree: RouteTree | undefined
): number | undefined {
  try {
    return resolvePage(pathnameOf(url), pages, tree).page.staleTime;
  } catch {
    return undefined;
  }
}

function gcTimeFor(
  url: string,
  pages: ReadonlyArray<BundledPage>,
  tree: RouteTree | undefined
): number | undefined {
  try {
    return resolvePage(pathnameOf(url), pages, tree).page.gcTime;
  } catch {
    return undefined;
  }
}

/** Everything the runtime needs from the component. */
export interface NavigationRuntimeOptions {
  readonly pages: ReadonlyArray<BundledPage>;
  readonly tree?: RouteTree;
  readonly events: RouterEvents;
  readonly current: () => PageState;
  readonly onState: (state: PageState) => void;
  readonly blockers: () => ReadonlySet<RouteBlocker>;
  readonly blockerSet: Set<RouteBlocker>;
  readonly viewTransitions: boolean;
  readonly ensureModules?: (pathname: string) => Promise<boolean>;
  readonly historyIndex: { current: number };
}

/** Build the visit function and the router surface for one tree. */
export function useNavigationRuntime(options: NavigationRuntimeOptions): {
  readonly visit: VisitFunction;
  readonly router: Router;
} {
  const {
    pages,
    tree,
    events,
    current,
    onState,
    blockers,
    blockerSet,
    viewTransitions,
    ensureModules,
    historyIndex,
  } = options;
  const staleTime = useCallback(
    (url: string) => staleTimeFor(url, pages, tree),
    [pages, tree]
  );
  const gcTime = useCallback(
    (url: string) => gcTimeFor(url, pages, tree),
    [pages, tree]
  );
  const visit = useMemo<VisitFunction>(
    () =>
      createVisit({
        pages,
        ...(tree !== undefined ? { tree } : {}),
        events,
        current,
        onState,
        blockers,
        viewTransitions,
        ...(ensureModules !== undefined ? { ensureModules } : {}),
        staleTime,
        gcTime,
        historyIndex: {
          read: () => historyIndex.current,
          write: (index) => {
            historyIndex.current = index;
          },
        },
      }),
    [
      pages,
      tree,
      events,
      current,
      onState,
      blockers,
      viewTransitions,
      ensureModules,
      staleTime,
      gcTime,
      historyIndex,
    ]
  );
  const router = useMemo<Router>(
    () => createRouter(visit, events, blockerSet),
    [visit, events, blockerSet]
  );
  return { visit, router };
}
