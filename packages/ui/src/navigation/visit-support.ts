// Soft-visit support: target resolution, cache inputs, pending boundary.
//
// Kept out of `visit.ts` (file budget) with structural input types so this
// module never imports the visit runtime back (no module cycle).

import { matchPattern, matchRoute } from "../routing";
import type { RouteTree } from "../routing";
import {
  pathnameOf,
  resolvePage,
  type BundledPage,
  type PageState,
} from "./navigation";
import type { RouteCacheOptions } from "./cache";

/** The parts of a visit runtime needed to resolve a target page. */
export interface TargetRuntime {
  readonly pages: ReadonlyArray<BundledPage>;
  readonly tree?: RouteTree;
}

/** The parts of a visit runtime needed to publish a pending state. */
export interface PendingRuntime extends TargetRuntime {
  readonly current: () => PageState;
  readonly onState: (state: PageState) => void;
}

/** Freshness/retention resolvers from page hints. */
export interface CacheHintRuntime extends TargetRuntime {
  readonly staleTime?: number | ((url: string) => number | undefined);
  readonly gcTime?: number | ((url: string) => number | undefined);
}

/** Resolve a URL's bundled page via the registry (tree-ranked when present). */
export function pageForTarget(
  runtime: TargetRuntime,
  target: string
): BundledPage | undefined {
  try {
    return resolvePage(pathnameOf(target), runtime.pages, runtime.tree);
  } catch {
    return undefined;
  }
}

/** The page's `loaderDeps` fingerprint for a target (fail-open: URL only). */
export function depsFor(runtime: TargetRuntime, target: string): unknown {
  const bundled = pageForTarget(runtime, target);
  const depsFn = bundled?.page.loaderDeps;
  if (bundled === undefined || depsFn === undefined) return undefined;
  const pathname = pathnameOf(target);
  const match =
    runtime.tree === undefined ? null : matchRoute(runtime.tree, pathname);
  const params = match?.params ?? matchPattern(bundled.pattern, pathname) ?? {};
  const search = Object.fromEntries(
    new URL(target, "http://localhost").searchParams.entries()
  );
  try {
    return depsFn({ params, search });
  } catch {
    return undefined;
  }
}

/** Cache inputs for one target: freshness, deps and write options. */
export function cacheInputsFor(
  runtime: CacheHintRuntime,
  target: string
): {
  readonly staleTime: number | undefined;
  readonly deps: unknown;
  readonly options: RouteCacheOptions;
} {
  const staleTime =
    typeof runtime.staleTime === "function"
      ? runtime.staleTime(target)
      : runtime.staleTime;
  const gcTime =
    typeof runtime.gcTime === "function"
      ? runtime.gcTime(target)
      : runtime.gcTime;
  const deps = depsFor(runtime, target);
  return {
    staleTime,
    deps,
    options: {
      ...(deps !== undefined ? { deps } : {}),
      ...(gcTime !== undefined ? { gcTime } : {}),
    },
  };
}

/** Publish a pending boundary for a slow visit (no head/history changes). */
export function publishPending(
  runtime: PendingRuntime,
  target: string,
  bundled: BundledPage
): void {
  const pathname = pathnameOf(target);
  const match =
    runtime.tree === undefined ? null : matchRoute(runtime.tree, pathname);
  runtime.onState({
    ...runtime.current(),
    url: target,
    boundary: "pending",
    pattern: match?.pattern ?? bundled.pattern,
    params: match?.params ?? matchPattern(bundled.pattern, pathname) ?? {},
    ...(match === null ? {} : { routeId: match.matches.at(-1)?.node.id }),
  });
}
