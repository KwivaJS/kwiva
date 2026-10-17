// Renderer — SSR pipeline, HTML shell, hydration seed (M4, batch 4.6).
//
// `renderPage(page, ctx, options)`: run `load` server-side, compose layouts
// (deepest first), `renderToString`, and wrap in the document shell with the
// hydration seed (`window.__KWIVA__ = { props }`) + client bundle script.
// `Accept: application/json` short-circuits to the data variant
// (`{ component, url, props }`) that soft navigation consumes — the same
// `load` feeds both, so first paint and client visits agree.
// `PageRedirect` → redirect response; `PageNotFound` → 404 shell.

import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";

import type { HttpContext } from "@kwiva/http";
import type { Session } from "@kwiva/core";

import {
  PageNotFound,
  PageRedirect,
  resolveHead,
  type Page,
} from "./define-page";
import {
  resolveLayouts,
  type DiscoveredLayout,
  type LayoutProps,
} from "./layout-resolution";

/** Seed embedded for hydration (`window.__KWIVA__`). */
export interface HydrationSeed {
  props: unknown;
  /** Auth session (layouts + `usePage` read it without a round-trip). */
  session: Session | null;
}

/** Options for `renderPage` / the pages controller. */
export interface RenderOptions {
  /** Discovered layout modules (`src/ui/layouts/`). */
  layouts?: ReadonlyArray<DiscoveredLayout>;
  /** Client bundle URL (default `/__kwiva/client.js`). */
  clientScript?: string;
  /** Extra script URLs (dev reload client, analytics, …). */
  extraScripts?: ReadonlyArray<string>;
  /** Derived route pattern (set by the pages controller for envelopes). */
  pattern?: string;
}

/** Escape text for HTML interpolation (titles, attributes). */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Serialize the hydration seed (XSS-safe: `<` escaped). */
export function serializeSeed(seed: HydrationSeed): string {
  return JSON.stringify(seed).replace(/</g, "\\u003c");
}

/** Render the `<head>` from a resolved page head. */
export function renderHead(
  head: ReturnType<typeof resolveHead>,
  pagePath: string
): string {
  const parts: string[] = [];
  parts.push(`<title>${escapeHtml(head.title ?? pagePath)}</title>`);
  for (const meta of head.meta ?? []) {
    const attrs = Object.entries({
      ...(meta.name !== undefined ? { name: meta.name } : {}),
      ...(meta.property !== undefined ? { property: meta.property } : {}),
      content: meta.content,
    })
      .map(([key, value]) => `${key}="${escapeHtml(value)}"`)
      .join(" ");
    parts.push(`<meta ${attrs}>`);
  }
  for (const link of head.link ?? []) {
    const attrs = Object.entries(link)
      .map(([key, value]) => `${key}="${escapeHtml(value)}"`)
      .join(" ");
    parts.push(`<link ${attrs}>`);
  }
  return parts.join("\n    ");
}

/** Wrap body HTML in the document shell. */
export function renderDocument(options: {
  head: string;
  body: string;
  seed: HydrationSeed;
  clientScript: string;
  extraScripts?: ReadonlyArray<string>;
}): string {
  const extras = (options.extraScripts ?? [])
    .map((src) => `<script src="${escapeHtml(src)}" defer></script>`)
    .join("\n    ");
  return `<!DOCTYPE html>
<html>
  <head>
    ${options.head}
  </head>
  <body>
    <div id="root">${options.body}</div>
    <script>window.__KWIVA__ = ${serializeSeed(options.seed)};</script>
    <script src="${escapeHtml(options.clientScript)}" defer></script>
    ${extras}
  </body>
</html>`;
}

/** 404 shell (unknown pages are Elysia 404s; thrown `notFound()` lands here). */
export function renderNotFound(url: string): Response {
  const body = renderDocument({
    head: "<title>Not found</title>",
    body: `<main><h1>404</h1><p>No page matches <code>${escapeHtml(url)}</code>.</p></main>`,
    seed: { props: null, session: null },
    clientScript: "/__kwiva/client.js",
  });
  return new Response(body, {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

/**
 * Render a page for an HTTP request: data variant for JSON clients, full
 * document otherwise. Never throws for page control flow (`redirect` /
 * `notFound` map to responses); handler errors propagate to `onError`.
 */
export async function renderPage<TProps>(
  page: Page<TProps>,
  ctx: HttpContext,
  options: RenderOptions = {}
): Promise<Response> {
  const pathname = new URL(ctx.request.url).pathname;
  let props: TProps;
  try {
    props = page.load === undefined ? ({} as TProps) : await page.load(ctx);
  } catch (error: unknown) {
    if (error instanceof PageRedirect) {
      return new Response(null, {
        status: error.status,
        headers: { location: error.path },
      });
    }
    if (error instanceof PageNotFound) return renderNotFound(pathname);
    throw error;
  }

  // Soft navigation: same load, JSON envelope, no document.
  const accept = ctx.request.headers.get("accept") ?? "";
  if (accept.includes("application/json")) {
    return Response.json({
      component: options.pattern ?? page.path ?? pathname,
      url: pathname,
      props,
    });
  }

  const session = ctx.session;
  const params = { ...ctx.params };
  const layouts = resolveLayouts(pathname, options.layouts ?? []);
  let tree: ReactElement | null = page.render(props);
  for (const layout of [...layouts].reverse()) {
    const layoutProps: LayoutProps = {
      children: tree,
      session,
      url: pathname,
      params,
    };
    tree = createElement(layout.component, layoutProps);
  }
  const body = renderToString(tree);
  const document = renderDocument({
    head: renderHead(resolveHead(page, props), page.path ?? pathname),
    body,
    seed: { props, session },
    clientScript: options.clientScript ?? "/__kwiva/client.js",
    extraScripts: options.extraScripts,
  });
  return new Response(document, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
