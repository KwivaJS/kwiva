// Shared page-tree composition — the single place layouts are wrapped.
//
// Used by both SSR renderers and the client `renderPageState` so the deepest
// layout always wraps the page first and ancestors compose outward, with the
// same `session` / `url` / `params` props on every side of the wire.

import { createElement, type ReactElement } from "react";

import { ErrorBoundary } from "./error-boundary";
import {
  resolveLayouts,
  type DiscoveredLayout,
  type LayoutProps,
  type ResolvedLayout,
} from "./layout-resolution";

/** Inputs for {@link composeTree}. */
export interface ComposeTreeOptions {
  /** Discovered layouts; resolution is scoped to `pathname`. */
  readonly layouts: ReadonlyArray<DiscoveredLayout>;
  /** Pre-resolved chain for this request (resolved once, shared). */
  readonly resolvedLayouts?: ReadonlyArray<ResolvedLayout>;
  /** URL used to select the matching layout chain. */
  readonly pathname: string;
  /** URL injected into layout props (may carry search on the client). */
  readonly url: string;
  /** Auth session injected into every layout. */
  readonly session: LayoutProps["session"];
  /** Matched path params injected into every layout. */
  readonly params: Record<string, string>;
  /** Opaque per-render query client injected into every layout. */
  readonly queryClient?: unknown;
  /** Opaque dehydrated query state injected into every layout. */
  readonly queryState?: unknown;
  /** Per-layout loader results keyed by discovered layout path. */
  readonly layoutData?: Readonly<Record<string, Record<string, unknown>>>;
  /** Wrap content in a route ErrorBoundary (route renderer + client visits). */
  readonly boundary?: boolean;
  /** Route error component used by the boundary fallback. */
  readonly errorComponent?:
    ((error: unknown, reset: () => void) => ReactElement | null) | undefined;
}

function errorFallback(): ReactElement {
  return createElement("div", { role: "alert" }, "Something went wrong");
}

/**
 * Compose page content with its route boundary and resolved layouts. Pure:
 * no I/O, no global state; the caller owns loading and head resolution.
 */
export function composeTree(
  content: ReactElement | null,
  options: ComposeTreeOptions
): ReactElement | null {
  const {
    layouts,
    pathname,
    url,
    session,
    params,
    errorComponent,
    queryClient,
    queryState,
    layoutData,
  } = options;
  let tree: ReactElement | null = content;
  if (options.boundary === true) {
    tree = createElement(ErrorBoundary, {
      children: content,
      fallback: (error: unknown, reset: () => void) =>
        errorComponent?.(error, reset) ?? errorFallback(),
    });
  }
  for (const layout of [
    ...(options.resolvedLayouts ?? resolveLayouts(pathname, layouts)),
  ].reverse()) {
    const layoutProps: LayoutProps = {
      children: tree,
      session,
      url,
      params,
      ...(queryClient !== undefined ? { queryClient } : {}),
      ...(queryState !== undefined ? { queryState } : {}),
      ...(layoutData?.[layout.path] !== undefined
        ? { data: layoutData[layout.path] }
        : {}),
    };
    tree = createElement(layout.component, layoutProps);
  }
  return tree;
}
