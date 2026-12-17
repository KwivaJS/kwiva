// Deprecated single-page entry over the ONE route pipeline.
//
// `renderPage(page, ctx, options)` predates the route renderer: it resolved a
// single page directly, with no matcher, middleware, search validation,
// layout head aggregation or v2 envelope. It now builds a one-page route tree
// and delegates to `renderRoute`, so both entries share every behavior
// (including staged response headers and control-flow mapping).

import type { HttpContext } from "@kwivajs/http";

import type { Page } from "../pages/define-page";
import type { DiscoveredPage } from "../pages/pages";
import { buildTree } from "../routing";
import { renderRoute } from "./route";
import type { RenderOptions } from "./renderer";

/**
 * Render one page for an HTTP request.
 *
 * @deprecated Use `renderRoute` with the pages controller tree; this entry
 * only exists for callers that still hold a single `definePage` unit.
 */
export async function renderPage<TProps>(
  page: Page<TProps>,
  ctx: HttpContext,
  options: RenderOptions = {}
): Promise<Response> {
  const pathname = new URL(ctx.request.url).pathname;
  const pattern = options.pattern ?? page.path ?? pathname;
  const entry: DiscoveredPage = {
    name: "renderPage",
    source: page.path ?? pathname,
    pattern,
    page: page as unknown as DiscoveredPage["page"],
  };
  const tree = buildTree([
    {
      id: "renderPage",
      kind: "page",
      path: pattern,
      mode: "exact",
      source: entry.source,
    },
  ]);
  return renderRoute(ctx, { ...options, tree, pages: [entry] });
}
