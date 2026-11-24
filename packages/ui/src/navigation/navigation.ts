// Typed navigation — context, hooks, resolution, envelope helpers (M4).
//
// Soft navigation loads the JSON envelope (`Accept: application/json` →
// `{ component, url, props }`): `resolvePage` maps a pathname to its bundled
// page, `fetchEnvelope` fetches it, `renderPageState` renders a page state
// through layouts (shared by hydration and visits). The navigation context and
// `usePage` / `useRouter` live here; `hydrateApp` (hydration.ts) and `Link`
// (link.ts) build on them. Layouts resolve client-side from the bundled
// layouts manifest (same `resolveLayouts` rule as the server). Progress:
// `router.on("start" | "finish" | "error")`. Prefetching and partial reloads
// are deferred (ADR-0017).

import {
  createContext,
  createElement,
  useContext,
  type ReactElement,
} from "react";

import type { Session } from "@kwiva/core";

import {
  matchPath,
  resolveLayouts,
  type DiscoveredLayout,
} from "../pages/layout-resolution";
import type { LayoutProps } from "../pages/layout-resolution";
import type { Page } from "../pages/define-page";

/** One visit's envelope (server JSON variant). */
export interface PageEnvelope {
  component: string;
  url: string;
  props: Record<string, unknown>;
  /** Resolved head (soft visits update the document with it). */
  head?: Record<string, unknown>;
}

/** Current page state (`usePage`). */
export interface PageState {
  url: string;
  component: string;
  props: Record<string, unknown>;
  session: Session | null;
  head?: Record<string, unknown>;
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

export type RouterListener = (payload: RouterEventPayload) => void;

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
    ...(envelope.head !== undefined ? { head: envelope.head } : {}),
  };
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

/** Render a page state through layouts (shared by hydrate + visits). */
export function renderPageState(
  state: PageState,
  pages: ReadonlyArray<BundledPage>,
  layouts: ReadonlyArray<DiscoveredLayout>
): ReactElement | null {
  const pathname = pathnameOf(state.url);
  const bundled = resolvePage(pathname, pages);
  const params = matchPath(bundled.pattern, pathname) ?? {};
  let tree = bundled.page.render(state.props);
  for (const layout of [...resolveLayouts(pathname, layouts)].reverse()) {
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

export { NavigationContext };
export type { NavigationContextValue };
