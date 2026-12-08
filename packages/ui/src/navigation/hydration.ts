// Hydration + soft-navigation runtime (M4/V3).
//
// `hydrateApp` reads `window.__KWIVA__`, renders into `#root` via
// `hydrateRoot`, and owns history: `popstate` restores a namespaced snapshot
// with zero network calls when valid, otherwise performs a replacing visit.
// Page state carries v2 route metadata (pattern/params/routeId) for hooks.

import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { hydrateRoot } from "react-dom/client";
import { parse as parseDevalue } from "devalue";
import { isRecord } from "@kwiva/core/guards";

import type { DiscoveredLayout } from "../pages/layout-resolution";
import { matchRoute } from "../routing";
import type { RouteTree } from "../routing";
import type { HydrationSeed } from "../render/renderer";
import { focusAndAnnounce } from "./a11y";
import { scopeRouteCache } from "./cache";
import { applyHead } from "./head";
import { readSnapshot, writeSnapshot } from "./history";
import {
  NavigationContext,
  RouterEvents,
  pathnameOf,
  renderPageState,
  resolvePage,
  resolvePageForState,
  resolvePageOrFallback,
  type BundledPage,
  type NavigationContextValue,
  type PageState,
  type RouteBlocker,
  type Router,
} from "./navigation";
import { installScrollRestoration } from "./scroll";
import { resolveModules, type ModuleLoader } from "./modules";
import { createVisit, type VisitFunction } from "./visit";

/** Runtime switches for `hydrateApp`. */
export interface RouterFlags {
  /** Disable the default scroll restoration listener (default: installed). */
  scrollRestoration?: boolean;
  /** Use `document.startViewTransition` around committed visits (default: off). */
  viewTransitions?: boolean;
}

export interface HydrateAppOptions {
  pages: ReadonlyArray<BundledPage>;
  layouts?: ReadonlyArray<DiscoveredLayout>;
  /** Progress emitter (a fresh one per call by default). */
  events?: RouterEvents;
  /** Generated route tree: ranked matching + v2 route metadata. */
  tree?: RouteTree;
  /** Lazy page modules from codegen; loaded on first visit to each route. */
  pageModules?: Readonly<Record<string, ModuleLoader>>;
  /** Lazy layout modules from codegen. */
  layoutModules?: Readonly<Record<string, ModuleLoader>>;
  /** Runtime switches (scroll restoration is installed by default). */
  flags?: RouterFlags;
}

/** Decode a `devalue` seed, accepting legacy JSON seeds from older builds. */
export function parseSeed(value: unknown): HydrationSeed & { url?: string } {
  if (
    isRecord(value) &&
    typeof value["__devalue"] === "string" &&
    Object.keys(value).length === 1
  ) {
    const parsed: unknown = parseDevalue(value["__devalue"]);
    if (isRecord(parsed)) {
      return parsed as unknown as HydrationSeed & { url?: string };
    }
  }
  if (!isRecord(value)) {
    throw new Error("hydrateApp: invalid seed");
  }
  return value as unknown as HydrationSeed & { url?: string };
}

interface TreeProps {
  pages: ReadonlyArray<BundledPage>;
  layouts: ReadonlyArray<DiscoveredLayout>;
  events: RouterEvents;
  tree?: RouteTree;
  pageModules?: Readonly<Record<string, ModuleLoader>>;
  layoutModules?: Readonly<Record<string, ModuleLoader>>;
  flags?: RouterFlags;
  initial: PageState;
  /** Dehydrated query state from the initial seed (opaque to the UI). */
  queryState?: unknown;
}

function initialMetadata(
  pathname: string,
  seed: HydrationSeed & { url?: string },
  pages: ReadonlyArray<BundledPage>,
  tree?: RouteTree
): Pick<PageState, "component" | "pattern" | "params" | "routeId"> {
  const match = tree === undefined ? null : matchRoute(tree, pathname);
  const bundled = resolvePageOrFallback(pathname, pages, tree);
  return {
    component: seed.component ?? match?.pattern ?? bundled.pattern,
    pattern: match?.pattern ?? bundled.pattern,
    params: match?.params ?? {},
    routeId: match?.matches.at(-1)?.node.id,
  };
}

/** Stable identity for scoping cached route data to the signed-in user. */
function identityOf(session: unknown): string | null {
  if (!isRecord(session)) return null;
  const userId = session["userId"];
  const sessionId = session["id"];
  if (typeof userId !== "string") {
    return typeof sessionId === "string" ? sessionId : null;
  }
  return typeof sessionId === "string" ? `${userId}:${sessionId}` : userId;
}

/** Restore a valid snapshot into page state (no fetch). */
function restoreSnapshot(
  snapshot: NonNullable<ReturnType<typeof readSnapshot>>,
  previous: PageState
): PageState {
  const props = isRecord(snapshot.data) ? snapshot.data : previous.props;
  return {
    ...previous,
    url: snapshot.url,
    component: snapshot.pattern ?? previous.component,
    props,
    head: snapshot.head,
    pattern: snapshot.pattern ?? previous.pattern,
    params: snapshot.params ?? previous.params,
    routeId: snapshot.routeId ?? previous.routeId,
    search: snapshot.search ?? previous.search,
    layoutData: snapshot.layoutData ?? previous.layoutData,
    status: undefined,
    boundary: undefined,
  };
}

/** Popstate: restore a valid snapshot or issue a replacing visit. */
function useHistoryRestore(
  visit: VisitFunction,
  events: RouterEvents,
  current: () => PageState,
  setPageState: (next: PageState) => void
): void {
  useEffect(() => {
    const onPopState = (): void => {
      const url = window.location.pathname + window.location.search;
      const snapshot = readSnapshot(window.history.state);
      if (
        snapshot !== undefined &&
        snapshot.url === url &&
        snapshot.data !== undefined
      ) {
        const next = restoreSnapshot(snapshot, current());
        setPageState(next);
        applyHead(next.head);
        events.emit("restore", { url });
        focusAndAnnounce(url);
        if (typeof snapshot.scrollY === "number") {
          window.scrollTo({ top: snapshot.scrollY, behavior: "instant" });
        }
        return;
      }
      void visit(url, { replace: true });
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      visit.abort();
    };
  }, [visit, events, current, setPageState]);
}

function makeModuleEnsurer(
  tree: RouteTree | undefined,
  pageModules: Readonly<Record<string, ModuleLoader>> | undefined,
  layoutModules: Readonly<Record<string, ModuleLoader>> | undefined,
  pagesRef: { current: Array<BundledPage> },
  layoutsRef: { current: Array<DiscoveredLayout> }
): (pathname: string) => Promise<boolean> {
  return async (pathname) => {
    if (pageModules === undefined && layoutModules === undefined) return true;
    if (tree === undefined) return true;
    const match = matchRoute(tree, pathname);
    if (match === null) return false;
    const resolved = await resolveModules(match, {
      pageModules,
      layoutModules,
    });
    if (resolved.page !== undefined) {
      if (!pagesRef.current.some((entry) => entry.id === resolved.page?.id)) {
        pagesRef.current.push(resolved.page);
      }
    }
    for (const layout of resolved.layouts) {
      if (!layoutsRef.current.some((entry) => entry.path === layout.path)) {
        layoutsRef.current.push(layout);
      }
    }
    return true;
  };
}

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

function NavigatedTree({
  pages,
  layouts,
  events,
  tree,
  pageModules,
  layoutModules,
  flags,
  initial,
  queryState,
}: TreeProps): ReactElement | null {
  const [pageState, setPageState] = useState<PageState>(initial);
  const stateRef = useRef(pageState);
  stateRef.current = pageState;
  const pagesRef = useRef<Array<BundledPage>>([...pages]);
  const layoutsRef = useRef<Array<DiscoveredLayout>>([...layouts]);
  const blockers = useRef(new Set<RouteBlocker>());
  const current = useCallback(() => stateRef.current, []);
  const ensureModules = useMemo(
    () =>
      makeModuleEnsurer(tree, pageModules, layoutModules, pagesRef, layoutsRef),
    [tree, pageModules, layoutModules]
  );

  const visit = useMemo<VisitFunction>(
    () =>
      createVisit({
        pages,
        ...(tree !== undefined ? { tree } : {}),
        events,
        current,
        onState: setPageState,
        blockers: () => blockers.current,
        viewTransitions: flags?.viewTransitions === true,
        ensureModules,
        staleTime: (url) => staleTimeFor(url, pages, tree),
        gcTime: (url) => gcTimeFor(url, pages, tree),
      }),
    [pages, tree, events]
  );

  const router = useMemo<Router>(
    () => ({
      visit,
      reload: () =>
        visit(window.location.pathname + window.location.search, {
          replace: true,
        }),
      back: () => window.history.back(),
      on: (event, listener) => events.on(event, listener),
      abort: () => visit.abort(),
      block: (blocker) => {
        blockers.current.add(blocker);
        return () => {
          blockers.current.delete(blocker);
        };
      },
    }),
    [visit, events]
  );

  useHistoryRestore(visit, events, current, setPageState);

  const value = useMemo<NavigationContextValue>(() => {
    const bundled = resolvePageForState(pageState, pages, tree);
    return {
      ...pageState,
      router,
      page: bundled.page,
      ...(tree !== undefined ? { tree } : {}),
    };
  }, [pageState, router, pages, tree]);

  return createElement(
    NavigationContext.Provider,
    { value },
    renderPageState(
      pageState,
      pagesRef.current,
      layoutsRef.current,
      tree,
      queryState
    )
  );
}

/**
 * Hydrate the server-rendered document and own soft navigation: reads
 * `window.__KWIVA__`, renders into `#root` via `hydrateRoot`, intercepts
 * history (back/forward restore a snapshot or re-fetch the envelope).
 */
export function hydrateApp(options: HydrateAppOptions): () => void {
  const layouts = options.layouts ?? [];
  const events = options.events ?? new RouterEvents();
  const disposeScroll =
    options.flags?.scrollRestoration === false
      ? undefined
      : installScrollRestoration(events);
  const rawSeed = (globalThis as unknown as { __KWIVA__?: unknown }).__KWIVA__;
  if (rawSeed === undefined) {
    throw new Error("hydrateApp: window.__KWIVA__ seed is missing");
  }
  const seed = parseSeed(rawSeed);
  // Drop cached pages whenever the auth identity changes (login/logout).
  scopeRouteCache(identityOf(seed.session));
  const location = window.location.pathname + window.location.search;
  const metadata = initialMetadata(
    window.location.pathname,
    seed,
    options.pages,
    options.tree
  );
  const initial: PageState = {
    url: seed.url ?? location,
    ...metadata,
    props: (seed.props ?? {}) as Record<string, unknown>,
    session: seed.session ?? null,
    head: seed.head,
    ...(seed.layoutData !== undefined ? { layoutData: seed.layoutData } : {}),
    ...(seed.matches !== undefined ? { search: {} } : {}),
  };
  writeSnapshot(window.history, {
    version: 1,
    url: initial.url,
    data: initial.props,
    ...(initial.routeId !== undefined ? { routeId: initial.routeId } : {}),
    ...(initial.pattern !== undefined ? { pattern: initial.pattern } : {}),
    ...(initial.params !== undefined ? { params: initial.params } : {}),
    ...(initial.layoutData !== undefined
      ? { layoutData: initial.layoutData }
      : {}),
    ...(initial.head !== undefined ? { head: initial.head } : {}),
    ...(typeof window.scrollY === "number" ? { scrollY: window.scrollY } : {}),
  });
  applyHead(initial.head);

  const root = document.getElementById("root");
  if (root === null) throw new Error('hydrateApp: missing <div id="root">');
  const reactRoot = hydrateRoot(
    root,
    createElement(NavigatedTree, {
      pages: options.pages,
      layouts,
      events,
      ...(options.tree !== undefined ? { tree: options.tree } : {}),
      ...(options.pageModules !== undefined
        ? { pageModules: options.pageModules }
        : {}),
      ...(options.layoutModules !== undefined
        ? { layoutModules: options.layoutModules }
        : {}),
      ...(options.flags !== undefined ? { flags: options.flags } : {}),
      initial,
      ...(seed.query !== undefined ? { queryState: seed.query } : {}),
    })
  );
  return () => {
    disposeScroll?.();
    reactRoot.unmount();
  };
}

export { applyHead };
