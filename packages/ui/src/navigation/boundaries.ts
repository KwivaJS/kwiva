// Local route boundaries — 400/404/500 envelopes render in place.

import { createElement, type ComponentType, type ReactElement } from "react";

import type { Page } from "../pages/define-page";
import type { PageState } from "./navigation";

function message(text: string): ReactElement {
  return createElement("div", { role: "alert" }, text);
}

/**
 * Render the matched page's nearest boundary for a non-200 visit. Boundaries
 * are owned by the page (definePage), with a minimal fallback so a failed
 * visit never blanks the shell or triggers a full reload.
 */
export function renderBoundaryContent(
  state: PageState,
  page: Page<Record<string, unknown>>
): ReactElement | null {
  if (state.boundary === "notFound") {
    return page.notFoundComponent?.() ?? message("Page not found");
  }
  if (state.boundary === "error") {
    return (
      page.errorComponent?.(state.error, () => {}) ??
      message("Something went wrong")
    );
  }
  if (state.boundary === "pending") {
    return page.pendingComponent?.() ?? message("Loading…");
  }
  // As an element, the page gets its own fiber: hooks work and boundaries catch.
  return createElement(
    page.render as ComponentType<Record<string, unknown>>,
    state.props
  );
}
