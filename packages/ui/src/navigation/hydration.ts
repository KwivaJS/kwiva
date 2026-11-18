// Hydration + soft-navigation runtime (M4).
//
// `hydrateApp` reads `window.__KWIVA__`, renders into `#root` via
// `hydrateRoot`, and owns history: `NavigatedTree` intercepts back/forward
// (re-fetch the envelope) and republishes page state through the navigation
// context. `createVisit` is the shared soft-visit function.

import {
  createElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { hydrateRoot } from "react-dom/client";

import type { DiscoveredLayout } from "../pages/layout-resolution";
import type { HydrationSeed } from "../render/renderer";
import {
  NavigationContext,
  RouterEvents,
  fetchEnvelope,
  mergePreserved,
  pathnameOf,
  renderPageState,
  resolvePage,
  type BundledPage,
  type NavigationContextValue,
  type PageState,
  type Router,
  type VisitOptions,
} from "./navigation";

export interface HydrateAppOptions {
  pages: ReadonlyArray<BundledPage>;
  layouts?: ReadonlyArray<DiscoveredLayout>;
  /** Progress emitter (a fresh one per call by default). */
  events?: RouterEvents;
}

interface TreeProps {
  pages: ReadonlyArray<BundledPage>;
  layouts: ReadonlyArray<DiscoveredLayout>;
  events: RouterEvents;
  initial: PageState;
}

/** Build the soft-visit function for one navigated tree. */
function createVisit(
  pages: ReadonlyArray<BundledPage>,
  events: RouterEvents,
  current: () => PageState,
  onState: (state: PageState) => void
): (url: string, options?: VisitOptions) => Promise<void> {
  return async (url, visitOptions = {}) => {
    events.emit("start", { url });
    try {
      const envelope = await fetchEnvelope(url);
      resolvePage(pathnameOf(envelope.url), pages);
      const next: PageState = {
        url: envelope.url,
        component: envelope.component,
        props: mergePreserved(
          current().props,
          envelope.props,
          visitOptions.preserveState
        ),
        session: current().session,
      };
      if (visitOptions.replace === true) {
        window.history.replaceState({}, "", next.url);
      } else {
        window.history.pushState({}, "", next.url);
      }
      onState(next);
      events.emit("finish", { url: next.url });
    } catch (error: unknown) {
      events.emit("error", { url, error });
      // Unresolvable visits degrade to a full reload (new document).
      window.location.assign(url);
    }
  };
}

function NavigatedTree({
  pages,
  layouts,
  events,
  initial,
}: TreeProps): ReactElement | null {
  const [pageState, setPageState] = useState<PageState>(initial);
  const stateRef = useRef(pageState);
  stateRef.current = pageState;

  const visit = useMemo(
    () => createVisit(pages, events, () => stateRef.current, setPageState),
    [pages, events]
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
    [visit, events]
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
    renderPageState(pageState, pages, layouts)
  );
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
  const initial: PageState = {
    url: window.location.pathname + window.location.search,
    component: resolvePage(window.location.pathname, options.pages).pattern,
    props: (seed.props ?? {}) as Record<string, unknown>,
    session: seed.session ?? null,
  };

  const root = document.getElementById("root");
  if (root === null) throw new Error('hydrateApp: missing <div id="root">');
  const reactRoot = hydrateRoot(
    root,
    createElement(NavigatedTree, {
      pages: options.pages,
      layouts,
      events,
      initial,
    })
  );
  return () => reactRoot.unmount();
}
