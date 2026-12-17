// Typed navigation — context, hooks, resolution, envelope helpers (M4/V3).
//
// Soft navigation loads a JSON envelope (`Accept: application/json`): v2
// carries `{ version, status, url, routeId, pattern, params, search, head,
// matches, redirect? }` and legacy v1 fields for one major. `resolvePage`
// maps a pathname to its bundled page (ranked tree when generated, pattern
// scan otherwise), `fetchEnvelope` fetches it, `renderPageState` renders a
// page state through layouts (shared by hydration and visits). Layouts resolve
// client-side from the bundled layouts manifest (same `resolveLayouts` rule
// as the server).

import { createContext, useContext, type ReactElement } from "react";

import type { Session } from "@kwivajs/core";

import type { PageSnapshot } from "../render/types";
import type { DiscoveredLayout } from "../pages/layout-resolution";
import {
  layoutComponent,
  layoutSegments,
  type ResolvedLayout,
} from "../pages/layout-resolution";
import {
  compareRank,
  compileRoute,
  matchPattern,
  matchRoute,
} from "../routing";
import type { RouteTree } from "../routing";
import { composeTree } from "../pages/compose";
import type { Page } from "../pages/define-page";
import { renderBoundaryContent } from "./boundaries";

export { fetchEnvelope } from "./envelope";
export type { EnvelopeMatch, PageEnvelope, RouteBoundary } from "./envelope";
import type { RouteBoundary } from "./envelope";

/** Current page state (`usePage`). */
export interface PageState extends PageSnapshot {
  url: string;
  component: string;
  props: Record<string, unknown>;
  session: Session | null;
  head?: Record<string, unknown>;
  /** Matched route identity (v2 tree; omitted by legacy seeds). */
  routeId?: string;
  /** Matched route pattern. */
  pattern?: string;
  /** Extracted path params. */
  params?: Record<string, string>;
  /** Validated search object. */
  search?: Record<string, unknown>;
  /** Envelope status for non-200 states. */
  status?: number;
  /** Local boundary selected by a 400/404/500 envelope. */
  boundary?: RouteBoundary;
  /** Error carried by a failed envelope. */
  error?: unknown;
}

/** A bundled page (pattern + factory + layouts come from the manifest). */
export interface BundledPage {
  readonly pattern: string;
  readonly page: Page<Record<string, unknown>>;
  /** Generated route id; lets a tree match bind to the exact page. */
  readonly id?: string;
}

/** Visit options. */
export interface VisitOptions {
  /** Replace history instead of pushing (default false). */
  replace?: boolean;
  /** Keep prop keys across the visit (`true` = all, list = named). */
  preserveState?: boolean | ReadonlyArray<string>;
  /** Internal: follow a redirect without counting as a new navigation. */
  redirectDepth?: number;
}

/** Router event names (additive). */
export type RouterEvent =
  | "start"
  | "finish"
  | "error"
  | "abort"
  | "cache-hit"
  | "prefetch"
  | "blocked"
  | "restore";

/** Event payloads. */
export interface RouterEventPayload {
  url: string;
  error?: unknown;
  /** Monotonic visit id (start/finish/error/abort). */
  visitId?: number;
  /** HTTP/envelope status when known. */
  status?: number;
  /** Matched route id when known. */
  routeId?: string;
  /** Reason for `abort` / `blocked` / `cache-hit`. */
  reason?: string;
}

export type RouterListener = (payload: RouterEventPayload) => void;

/** A blocker: return `true` to cancel a pending visit. */
export type RouteBlocker = (
  next: string,
  current: string
) => boolean | Promise<boolean>;

/** Tiny emitter for visit progress (start/finish/error + V3 signals). */
export class RouterEvents {
  private readonly listeners = new Map<RouterEvent, Set<RouterListener>>();

  on(event: RouterEvent, listener: RouterListener): () => void {
    let set = this.listeners.get(event);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  emit(event: RouterEvent, payload: RouterEventPayload): void {
    // Copy: listeners may unsubscribe mid-emit (reentrancy safety).
    // eslint-disable-next-line eslint-plugin-unicorn/no-useless-spread
    for (const listener of [...(this.listeners.get(event) ?? [])]) {
      try {
        listener(payload);
      } catch {
        // Observer failures never break navigation.
      }
    }
  }
}

export interface Router {
  visit(url: string, options?: VisitOptions): Promise<void>;
  reload(): Promise<void>;
  back(): void;
  on(event: RouterEvent, listener: RouterListener): () => void;
  /** Cancel the in-flight visit (when the router owns one). */
  abort?(): void;
  /** Register a navigation blocker; returns an unsubscribe function. */
  block?(blocker: RouteBlocker): () => void;
}

export interface NavigationContextValue extends PageState {
  router: Router;
  /** Matched page — used by `useSearch` to find `validateSearch`. */
  page?: Page<Record<string, unknown>>;
  /** Generated tree — used by `useMatch`. */
  tree?: RouteTree;
}

const NavigationContext = createContext<NavigationContextValue | null>(null);

/** Read the current page (`{ url, component, props, session }`). */
export function usePage<TProps = Record<string, unknown>>(): Omit<
  PageState,
  "props"
> & { props: TProps } {
  const value = useContext(NavigationContext);
  if (value === null) {
    throw new Error(
      "usePage must be used inside a navigated tree (hydrateApp)"
    );
  }
  return value as Omit<PageState, "props"> & { props: TProps };
}

/** Navigate: `visit`, `reload`, `back`, progress events. */
export function useRouter(): Router {
  const value = useContext(NavigationContext);
  if (value === null) {
    throw new Error(
      "useRouter must be used inside a navigated tree (hydrateApp)"
    );
  }
  return value.router;
}

/**
 * Resolve a pathname to its bundled page. With a generated tree, the ranked
 * matcher picks the page (by route id, then pattern); otherwise patterns are
 * scanned in rank order. Throws when nothing matches (callers full-reload).
 */
export function resolvePage(
  pathname: string,
  pages: ReadonlyArray<BundledPage>,
  tree?: RouteTree
): BundledPage {
  if (tree !== undefined) {
    const match = matchRoute(tree, pathname);
    if (match === null) throw new Error(`no page matches "${pathname}"`);
    const byId = pages.find((bundled) =>
      match.matches.some((entry) => entry.node.id === bundled.id)
    );
    const best =
      byId ?? pages.find((bundled) => bundled.pattern === match.pattern);
    if (best !== undefined) return best;
    throw new Error(`no bundled page for "${match.pattern}"`);
  }
  const matches = pages
    .map((bundled) => ({ bundled, rank: compileRoute(bundled.pattern).rank }))
    .filter(
      (candidate) => matchPattern(candidate.bundled.pattern, pathname) !== null
    )
    .sort((a, b) => compareRank(a.rank, b.rank));
  const best = matches[0];
  if (best === undefined) throw new Error(`no page matches "${pathname}"`);
  return best.bundled;
}

/**
 * Resolve a pathname, falling back to the bundled `/404` page. Direct
 * hydration of an unmatched URL must render the not-found page exactly like a
 * server 404 instead of throwing and aborting the mount.
 */
export function resolvePageOrFallback(
  pathname: string,
  pages: ReadonlyArray<BundledPage>,
  tree?: RouteTree
): BundledPage {
  try {
    return resolvePage(pathname, pages, tree);
  } catch (error: unknown) {
    const fallback = pages.find((candidate) => candidate.pattern === "/404");
    if (fallback === undefined) throw error;
    return fallback;
  }
}

/** Merge preserved prop keys from the previous state into the next. */
export function mergePreserved(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
  preserveState: boolean | ReadonlyArray<string> | undefined
): Record<string, unknown> {
  if (preserveState === undefined || preserveState === false) return next;
  // Fresh server props win; preserved keys only fill what the visit omitted.
  if (preserveState === true) return { ...previous, ...next };
  const merged = { ...next };
  for (const key of preserveState) {
    if (key in previous) merged[key] = previous[key];
  }
  return merged;
}

/** Pathname of an app-relative URL (resolved against a dummy origin). */
export function pathnameOf(url: string): string {
  return new URL(url, "http://localhost").pathname;
}

/** Resolve a state's page, allowing a local boundary on unmatched URLs. */
export function resolvePageForState(
  state: PageState,
  pages: ReadonlyArray<BundledPage>,
  tree?: RouteTree
): BundledPage {
  try {
    return resolvePage(pathnameOf(state.url), pages, tree);
  } catch (error: unknown) {
    // A local 404/400 boundary may carry an unmatched URL: render through the
    // boundary's own page instead of falling back to a document reload.
    const fallback =
      pages.find((candidate) => candidate.pattern === state.pattern) ??
      pages.find((candidate) => candidate.pattern === "/404");
    if (fallback === undefined) throw error;
    return fallback;
  }
}

/** Render a page state through layouts (shared by hydrate + visits). */
export function renderPageState(
  state: PageState,
  pages: ReadonlyArray<BundledPage>,
  layouts: ReadonlyArray<DiscoveredLayout>,
  tree?: RouteTree,
  /** Opaque dehydrated query state; only the initial hydration passes it. */
  queryState?: unknown
): ReactElement | null {
  const bundled = resolvePageForState(state, pages, tree);
  const params =
    state.params ?? matchPattern(bundled.pattern, pathnameOf(state.url)) ?? {};
  const resolved =
    state.layouts === undefined
      ? undefined
      : orderedLayouts(state.layouts, layouts);
  return composeTree(renderBoundaryContent(state, bundled.page), {
    layouts,
    ...(resolved !== undefined ? { resolvedLayouts: resolved } : {}),
    pathname: pathnameOf(state.url),
    url: state.url,
    session: state.session,
    params,
    boundary: true,
    errorComponent: bundled.page.errorComponent,
    queryState,
    ...(state.layoutData !== undefined ? { layoutData: state.layoutData } : {}),
  });
}

/**
 * Map server-resolved layout paths to the bundled layout modules, preserving
 * the server's chain order (root → deepest). Unknown paths are skipped (a
 * stale manifest must not crash navigation).
 */
function orderedLayouts(
  paths: readonly string[],
  layouts: ReadonlyArray<DiscoveredLayout>
): ResolvedLayout[] {
  const byPath = new Map(layouts.map((layout) => [layout.path, layout]));
  const resolved: ResolvedLayout[] = [];
  for (const path of paths) {
    const layout = byPath.get(path);
    if (layout === undefined) continue;
    resolved.push({
      path: layout.path,
      segments: layoutSegments(layout.path),
      component: layoutComponent(layout.module, layout.path),
    });
  }
  return resolved;
}

export { NavigationContext };
