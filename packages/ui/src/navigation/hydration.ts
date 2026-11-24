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
import { parse as parseDevalue } from "devalue";
import { isRecord } from "@kwiva/core/guards";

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

/** Update document metadata after a soft visit (title + meta + canonical). */
export function applyHead(head: Record<string, unknown> | undefined): void {
  if (head === undefined || typeof document === "undefined") return;
  if (typeof head["title"] === "string") document.title = head["title"];
  const meta = Array.isArray(head["meta"]) ? head["meta"] : [];
  for (const entry of meta) {
    if (!isRecord(entry)) continue;
    const selector =
      typeof entry["name"] === "string"
        ? `meta[name="${String(entry["name"])}"]`
        : typeof entry["property"] === "string"
          ? `meta[property="${String(entry["property"])}"]`
          : undefined;
    if (selector === undefined) continue;
    let element = document.head.querySelector(selector);
    if (element === null) {
      element = document.createElement("meta");
      if (typeof entry["name"] === "string") {
        element.setAttribute("name", String(entry["name"]));
      } else {
        element.setAttribute("property", String(entry["property"]));
      }
      document.head.append(element);
    }
    element.setAttribute("content", String(entry["content"] ?? ""));
  }
  if (typeof head["canonical"] === "string") {
    let link = document.head.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]'
    );
    if (link === null) {
      link = document.createElement("link");
      link.rel = "canonical";
      document.head.append(link);
    }
    link.href = head["canonical"];
  }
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
        ...(envelope.head !== undefined ? { head: envelope.head } : {}),
      };
      if (visitOptions.replace === true) {
        window.history.replaceState({}, "", next.url);
      } else {
        window.history.pushState({}, "", next.url);
      }
      onState(next);
      applyHead(next.head);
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
  const rawSeed = (globalThis as unknown as { __KWIVA__?: unknown }).__KWIVA__;
  if (rawSeed === undefined) {
    throw new Error("hydrateApp: window.__KWIVA__ seed is missing");
  }
  const seed = parseSeed(rawSeed);
  const location = window.location.pathname + window.location.search;
  const initial: PageState = {
    url: seed.url ?? location,
    component:
      seed.component ??
      resolvePage(window.location.pathname, options.pages).pattern,
    props: (seed.props ?? {}) as Record<string, unknown>,
    session: seed.session ?? null,
    head: seed.head,
  };

  applyHead(initial.head);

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
