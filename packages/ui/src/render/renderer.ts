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
import { escapeHtml } from "@kwiva/core/html";
import type { HydrationSeed } from "./types";

import {
  PageNotFound,
  PageRedirect,
  resolveHead,
  type Page,
} from "../pages/define-page";
import {
  resolveLayouts,
  type DiscoveredLayout,
  type LayoutProps,
} from "../pages/layout-resolution";
import { documentEpilogue, documentPrologue, renderDocument } from "./document";
import { assetTags, type AssetManifest } from "./assets";
import { streamPage } from "./stream";

export {
  documentEpilogue,
  documentPrologue,
  documentPrologueWithSeed,
  renderDocument,
  serializeSeed,
  escapeHtml,
} from "./document";

export type { HydrationSeed, RouteDataEntry, RouteEnvelopeV2 } from "./types";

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
  /** Params extracted by the owned matcher (Elysia wildcard params are unusable). */
  params?: Record<string, string>;
  /** Emit the document as a stream instead of a single string. */
  stream?: boolean;
  /** Asset manifest (entry script + styles come from the build). */
  assets?: AssetManifest;
  /** Entry name inside `assets` (default `client`). */
  entry?: string;
  /** Observe streaming render errors (forwarded to React's `onError`). */
  onError?: (error: unknown) => void;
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
      .map(([key, value]) => `${key}="${escapeHtml(String(value))}"`)
      .join(" ");
    parts.push(`<meta ${attrs}>`);
  }
  for (const link of head.link ?? []) {
    // Only known attributes reach the markup; an attacker-controlled `href`
    // cannot inject a `javascript:` URL or unknown event-handler attributes.
    const attrs: string[] = [];
    const allowed = ["rel", "href", "media", "as", "crossorigin", "type"];
    for (const key of allowed) {
      const value = (link as Record<string, unknown>)[key];
      if (value === undefined || value === null) continue;
      const text = String(value);
      if (key === "href" && !/^(https?:|\/|#)/i.test(text)) continue;
      attrs.push(`${key}="${escapeHtml(text)}"`);
    }
    if (attrs.length > 0) parts.push(`<link ${attrs.join(" ")}>`);
  }
  if (head.canonical !== undefined) {
    parts.push(`<link rel="canonical" href="${escapeHtml(head.canonical)}">`);
  }
  if (head.robots !== undefined) {
    parts.push(`<meta name="robots" content="${escapeHtml(head.robots)}">`);
  }
  const jsonLd =
    head.jsonLd === undefined
      ? []
      : Array.isArray(head.jsonLd)
        ? head.jsonLd
        : [head.jsonLd];
  for (const payload of jsonLd) {
    const json = JSON.stringify(payload).replace(/</g, "\\u003c");
    parts.push(`<script type="application/ld+json">${json}</script>`);
  }
  return parts.join("\n    ");
}

/** 404 shell (unknown pages are Elysia 404s; thrown `notFound()` lands here). */
export function renderNotFound(
  url: string,
  clientScript = "/__kwiva/client.js"
): Response {
  const body = renderDocument({
    head: "<title>Not found</title>",
    body: `<main><h1>404</h1><p>No page matches <code>${escapeHtml(url)}</code>.</p></main>`,
    seed: { props: null, session: null },
    clientScript,
  });
  return new Response(body, {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

/** Compose a page render with its resolved layout chain (deepest wraps first). */
function composePageTree<TProps>(
  page: Page<TProps>,
  props: TProps,
  pathname: string,
  layouts: ReadonlyArray<DiscoveredLayout>,
  session: HttpContext["session"],
  params: Record<string, string>
): ReactElement | null {
  let tree = page.render(props);
  for (const layout of [...resolveLayouts(pathname, layouts)].reverse()) {
    tree = createElement(layout.component, {
      children: tree,
      session,
      url: pathname,
      params,
    } satisfies LayoutProps);
  }
  return tree;
}

/** Turn a resolved tree into a streamed or buffered document response. */
async function documentResponse(
  options: RenderOptions,
  head: string,
  tree: ReactElement | null,
  seed: HydrationSeed,
  clientScript: string
): Promise<Response> {
  if (options.stream === true) {
    return streamPage({
      head,
      tree,
      seed,
      clientScript,
      ...(options.extraScripts !== undefined
        ? { extraScripts: options.extraScripts }
        : {}),
      ...(options.onError !== undefined ? { onError: options.onError } : {}),
    });
  }
  const document = renderDocument({
    head,
    body: renderToString(tree),
    seed,
    clientScript,
    extraScripts: options.extraScripts,
  });
  return new Response(document, {
    status: 200,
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
    if (error instanceof PageNotFound) {
      return renderNotFound(pathname, options.clientScript);
    }
    throw error;
  }

  // Soft navigation: same load, JSON envelope, no document.
  const accept = ctx.request.headers.get("accept") ?? "";
  if (accept.includes("application/json")) {
    return Response.json({
      component: options.pattern ?? page.path ?? pathname,
      url: pathname,
      props,
      head: resolveHead(page, props),
    });
  }

  const tree = composePageTree(
    page,
    props,
    pathname,
    options.layouts ?? [],
    ctx.session,
    { ...ctx.params, ...options.params }
  );
  const tags =
    options.assets === undefined
      ? { head: "", script: undefined }
      : assetTags(options.assets, options.entry);
  const resolvedHead = resolveHead(page, props);
  const head = [renderHead(resolvedHead, page.path ?? pathname), tags.head]
    .filter((part) => part !== "")
    .join("\n    ");
  const clientScript =
    tags.script ?? options.clientScript ?? "/__kwiva/client.js";
  const component = options.pattern ?? page.path ?? pathname;
  const seed = {
    props,
    session: ctx.session,
    url: pathname,
    component,
    head: resolvedHead as unknown as Record<string, unknown>,
  };
  return documentResponse(options, head, tree, seed, clientScript);
}
