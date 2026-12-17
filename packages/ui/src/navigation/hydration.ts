// Hydration + soft-navigation runtime (M4/V3).
//
// `hydrateApp` reads `window.__KWIVA__`, renders into `#root` via
// `hydrateRoot`, and owns history: `popstate` restores a namespaced snapshot
// with zero network calls when valid, otherwise performs a replacing visit.
// Page state carries v2 route metadata (pattern/params/routeId) for hooks.

import {
  createElement,
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { hydrateRoot } from "react-dom/client";
import { parse as parseDevalue } from "devalue";
import { isRecord } from "@kwivajs/core/guards";

import type { DiscoveredLayout } from "../pages/layout-resolution";
import { matchRoute } from "../routing";
import type { RouteTree } from "../routing";
import type { HydrationSeed } from "../render/renderer";
import { identityOf, scopeRouteCache } from "./cache";
import { applyHead } from "./head";
import { readSnapshot, writeSnapshot } from "./history";
import { useHistoryRestore } from "./history-restore";
import {
  NavigationContext,
  RouterEvents,
  renderPageState,
  resolvePageForState,
  resolvePageOrFallback,
  type BundledPage,
  type NavigationContextValue,
  type PageState,
  type RouteBlocker,
} from "./navigation";
import { useNavigationRuntime } from "./navigation-runtime";
import { installScrollRestoration } from "./scroll";
import { resolveModules, type ModuleLoader } from "./modules";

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
  /** Observe React hydration mismatches (React's default logs to console). */
  onRecoverableError?: (error: unknown) => void;
}

/** Decode a `devalue` seed, accepting legacy JSON seeds from older builds. */
export function parseSeed(value: unknown): HydrationSeed & { url?: string } {
  const decoded =
    isRecord(value) &&
    typeof value["__devalue"] === "string" &&
    Object.keys(value).length === 1
      ? (parseDevalue(value["__devalue"]) as unknown)
      : value;
  if (!isRecord(decoded)) {
    throw new Error("hydrateApp: invalid seed");
  }
  const version = decoded["version"];
  if (version !== undefined && version !== 2) {
    throw new Error(`hydrateApp: unsupported seed version ${String(version)}`);
  }
  if (decoded["matches"] !== undefined && !isRecord(decoded["matches"])) {
    throw new Error("hydrateApp: seed matches must be an object");
  }
  if (decoded["url"] !== undefined && typeof decoded["url"] !== "string") {
    throw new Error("hydrateApp: seed url must be a string");
  }
  return decoded as unknown as HydrationSeed & { url?: string };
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
  const blockersOf = useCallback(() => blockers.current, []);
  const historyIndex = useRef(readSnapshot(window.history.state)?.index ?? 0);
  const current = useCallback(() => stateRef.current, []);
  const ensureModules = useMemo(
    () =>
      makeModuleEnsurer(tree, pageModules, layoutModules, pagesRef, layoutsRef),
    [tree, pageModules, layoutModules]
  );

  const { visit, router } = useNavigationRuntime({
    pages,
    ...(tree !== undefined ? { tree } : {}),
    events,
    current,
    onState: setPageState,
    blockers: blockersOf,
    blockerSet: blockers.current,
    viewTransitions: flags?.viewTransitions === true,
    ...(ensureModules !== undefined ? { ensureModules } : {}),
    historyIndex,
  });

  useHistoryRestore(
    visit,
    events,
    current,
    setPageState,
    blockersOf,
    historyIndex
  );

  const value = useMemo<NavigationContextValue>(() => {
    const bundled = resolvePageForState(pageState, pagesRef.current, tree);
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
    ...(seed.search !== undefined ? { search: seed.search } : {}),
    ...(seed.layoutData !== undefined ? { layoutData: seed.layoutData } : {}),
    ...(seed.layouts !== undefined ? { layouts: seed.layouts } : {}),
  };
  // The snapshot always mirrors the current address bar; a legacy seed may
  // carry a pathname-only URL and must not rewrite away the query string.
  writeSnapshot(window.history, {
    version: 1,
    url: location,
    index: readSnapshot(window.history.state)?.index ?? 0,
    data: initial.props,
    ...(initial.routeId !== undefined ? { routeId: initial.routeId } : {}),
    ...(initial.pattern !== undefined ? { pattern: initial.pattern } : {}),
    ...(initial.params !== undefined ? { params: initial.params } : {}),
    ...(initial.layoutData !== undefined
      ? { layoutData: initial.layoutData }
      : {}),
    ...(initial.layouts !== undefined ? { layouts: initial.layouts } : {}),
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
    }),
    options.onRecoverableError === undefined
      ? undefined
      : { onRecoverableError: options.onRecoverableError }
  );
  // Island hydration checks this marker: one owner per document.
  root.setAttribute("data-kwiva-hydrated", "app");
  return () => {
    disposeScroll?.();
    reactRoot.unmount();
  };
}

export { applyHead };
