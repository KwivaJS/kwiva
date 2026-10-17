// Typed navigation — Link, useRouter, usePage, hydration (M4, batch 4.5).
//
// Soft navigation over the JSON envelope (`Accept: application/json` →
// `{ component, url, props }`): `visit` fetches the envelope, resolves the
// component by pattern, pushes history, and re-renders — no full reload.
// Layouts resolve client-side from the bundled layouts manifest (same
// `resolveLayouts` rule as the server). `preserveState` shallow-merges
// retained prop keys. Progress: `router.on("start" | "finish" | "error")`.
// Prefetching and partial reloads are deferred (ADR-0017).

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
} from "react";
import { hydrateRoot } from "react-dom/client";

import type { Session } from "@kwiva/core";

import {
  matchPath,
  resolveLayouts,
  type DiscoveredLayout,
} from "./layout-resolution";
import type { HydrationSeed } from "./renderer";
import type { LayoutProps } from "./layout-resolution";
import type { Page } from "./define-page";

/** One visit's envelope (server JSON variant). */
export interface PageEnvelope {
  component: string;
  url: string;
  props: Record<string, unknown>;
}

/** Current page state (`usePage`). */
export interface PageState {
  url: string;
  component: string;
  props: Record<string, unknown>;
  session: Session | null;
}

/** A bundled page (pattern + factory + layouts come from the manifest). */
export interface BundledPage {
  readonly pattern: string;
  readonly page: Page<Record<string, unknown>>;
}

/** Visit options. */
export interface VisitOptions {
  /** Replace history instead of pushing (default false). */
  replace?: boolean;
  /** Keep prop keys across the visit (`true` = all, list = named). */
  preserveState?: boolean | ReadonlyArray<string>;
}

/** Router event names. */
export type RouterEvent = "start" | "finish" | "error";

/** Event payloads. */
export interface RouterEventPayload {
  url: string;
  error?: unknown;
}

type RouterListener = (payload: RouterEventPayload) => void;

/** Tiny emitter for visit progress (start/finish/error). */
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
}

interface NavigationContextValue extends PageState {
  router: Router;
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
 * Resolve a pathname to its bundled page (pattern match). Throws when no
 * page matches (callers fall back to a full reload).
 */
export function resolvePage(
  pathname: string,
  pages: ReadonlyArray<BundledPage>
): BundledPage {
  for (const bundled of pages) {
    if (matchPath(bundled.pattern, pathname) !== null) return bundled;
  }
  throw new Error(`no page matches "${pathname}"`);
}

/** Fetch the JSON envelope for a soft visit. */
export async function fetchEnvelope(url: string): Promise<PageEnvelope> {
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    credentials: "same-origin",
  });
  if (!response.ok) {
    throw new Error(
      `visit to "${url}" failed with status ${String(response.status)}`
    );
  }
  const envelope = (await response.json()) as Partial<PageEnvelope>;
  if (
    typeof envelope.component !== "string" ||
    typeof envelope.url !== "string" ||
    typeof envelope.props !== "object" ||
    envelope.props === null
  ) {
    throw new Error(`invalid page envelope from "${url}"`);
  }
  return {
    component: envelope.component,
    url: envelope.url,
    props: envelope.props as Record<string, unknown>,
  };
}

function mergePreserved(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
  preserveState: boolean | ReadonlyArray<string> | undefined
): Record<string, unknown> {
  if (preserveState === undefined || preserveState === false) return next;
  if (preserveState === true) return { ...next, ...previous };
  const merged = { ...next };
  for (const key of preserveState) {
    if (key in previous) merged[key] = previous[key];
  }
  return merged;
}

/** Render a page state through layouts (shared by hydrate + visits). */
export function renderPageState(
  state: PageState,
  pages: ReadonlyArray<BundledPage>,
  layouts: ReadonlyArray<DiscoveredLayout>
): ReactElement | null {
  const bundled = resolvePage(
    new URL(state.url, "http://localhost").pathname,
    pages
  );
  const params =
    matchPath(
      bundled.pattern,
      new URL(state.url, "http://localhost").pathname
    ) ?? {};
  let tree = bundled.page.render(state.props);
  for (const layout of [
    ...resolveLayouts(new URL(state.url, "http://localhost").pathname, layouts),
  ].reverse()) {
    const layoutProps: LayoutProps = {
      children: tree,
      session: state.session,
      url: state.url,
      params,
    };
    tree = createElement(layout.component, layoutProps);
  }
  return tree;
}

export interface HydrateAppOptions {
  pages: ReadonlyArray<BundledPage>;
  layouts?: ReadonlyArray<DiscoveredLayout>;
  /** Progress emitter (a fresh one per call by default). */
  events?: RouterEvents;
}

/**
 * Hydrate the server-rendered document and own soft navigation: reads
 * `window.__KWIVA__`, renders into `#root` via `hydrateRoot`, intercepts
 * history (back/forward re-fetch the envelope).
 */
export function hydrateApp(options: HydrateAppOptions): () => void {
  const layouts = options.layouts ?? [];
  const events = options.events ?? new RouterEvents();
  const seed = (
    globalThis as unknown as { __KWIVA__?: HydrationSeed & { url?: string } }
  ).__KWIVA__;
  if (seed === undefined) {
    throw new Error("hydrateApp: window.__KWIVA__ seed is missing");
  }
  const initialPath = window.location.pathname + window.location.search;
  const initialPattern = resolvePage(
    window.location.pathname,
    options.pages
  ).pattern;
  const state: PageState = {
    url: initialPath,
    component: initialPattern,
    props: (seed.props ?? {}) as Record<string, unknown>,
    session: seed.session ?? null,
  };

  function NavigatedTree({
    current,
  }: {
    current: PageState;
  }): ReactElement | null {
    const [pageState, setPageState] = useState<PageState>(current);
    const stateRef = useRef(pageState);
    stateRef.current = pageState;

    const visit = useCallback(
      async (url: string, visitOptions: VisitOptions = {}): Promise<void> => {
        events.emit("start", { url });
        try {
          const envelope = await fetchEnvelope(url);
          resolvePage(
            new URL(envelope.url, "http://localhost").pathname,
            options.pages
          );
          const next: PageState = {
            url: envelope.url,
            component: envelope.component,
            props: mergePreserved(
              stateRef.current.props,
              envelope.props,
              visitOptions.preserveState
            ),
            session: stateRef.current.session,
          };
          if (visitOptions.replace === true) {
            window.history.replaceState({}, "", next.url);
          } else {
            window.history.pushState({}, "", next.url);
          }
          setPageState(next);
          events.emit("finish", { url: next.url });
        } catch (error: unknown) {
          events.emit("error", { url, error });
          // Unresolvable visits degrade to a full reload (new document).
          window.location.assign(url);
        }
      },
      []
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
      }),
      [visit]
    );

    useEffect(() => {
      const onPopState = (): void => {
        void visit(window.location.pathname + window.location.search, {
          replace: true,
        });
      };
      window.addEventListener("popstate", onPopState);
      return () => window.removeEventListener("popstate", onPopState);
    }, [visit]);

    const value = useMemo<NavigationContextValue>(
      () => ({ ...pageState, router }),
      [pageState, router]
    );
    return createElement(
      NavigationContext.Provider,
      { value },
      renderPageState(pageState, options.pages, layouts)
    );
  }

  const root = document.getElementById("root");
  if (root === null) throw new Error('hydrateApp: missing <div id="root">');
  const reactRoot = hydrateRoot(
    root,
    createElement(NavigatedTree, { current: state })
  );
  return () => reactRoot.unmount();
}

// ---------------------------------------------------------------------------
// Link
// ---------------------------------------------------------------------------

export interface LinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
}

/**
 * Typed anchor: same-origin left-clicks soft-visit, modifiers/new-tab and
 * external URLs behave like a plain anchor. `href` types against the page
 * tree when codegen runs (plain strings otherwise).
 */
export function Link({
  href,
  onClick,
  children,
  ...rest
}: LinkProps): ReactElement {
  const value = useContext(NavigationContext);
  const handleClick = (event: ReactMouseEvent<HTMLAnchorElement>): void => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    let target: URL;
    try {
      target = new URL(href, window.location.origin);
    } catch {
      return;
    }
    if (target.origin !== window.location.origin) return;
    event.preventDefault();
    if (value === null) {
      window.location.assign(target.pathname + target.search);
      return;
    }
    void value.router.visit(target.pathname + target.search);
  };
  return createElement("a", { ...rest, href, onClick: handleClick }, children);
}
