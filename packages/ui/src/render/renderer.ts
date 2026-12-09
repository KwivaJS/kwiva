// Renderer — SSR pipeline, HTML shell, hydration seed (M4, batch 4.6).
//
// `renderPage(page, ctx, options)`: run `load` server-side, compose layouts
// (deepest first), `renderToString`, and wrap in the document shell with the
// hydration seed (`window.__KWIVA__ = { props }`) + client bundle script.
// `Accept: application/json` short-circuits to the data variant
// (`{ component, url, props }`) that soft navigation consumes — the same
// `load` feeds both, so first paint and client visits agree.
// `PageRedirect` → redirect response; `PageNotFound` → 404 shell.

import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";

import type { HttpContext } from "@kwiva/http";
import { escapeHtml } from "@kwiva/core/html";
import type { HydrationSeed, QueryRendering } from "./types";
import { prepareQueryTree } from "./query-render";

import { composeTree } from "../pages/compose";
import {
  PageNotFound,
  PageRedirect,
  resolveHead,
  type Page,
} from "../pages/define-page";
import type { DiscoveredLayout } from "../pages/layout-resolution";
import { renderDocument } from "./document";
import { normalizeHead, serializeJsonLd } from "./head-fields";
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

export type {
  HydrationSeed,
  QueryRendering,
  RouteDataEntry,
  RouteEnvelopeV2,
} from "./types";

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
  /**
   * Automatic SSR query-cache hydration seam (supplied by `@kwiva/client`).
   * Buffered document renders create one isolated query client, flush the
   * queries the tree starts, and embed the dehydrated cache in the seed.
   * Streaming renders and JSON envelopes skip it.
   */
  queryRendering?: QueryRendering;
}

/** Render the `<head>` from a resolved page head. */
export function renderHead(
  head: ReturnType<typeof resolveHead>,
  pagePath: string
): string {
  const fields = normalizeHead(head, pagePath);
  const parts: string[] = [];
  if (fields.title !== undefined) {
    parts.push(`<title>${escapeHtml(fields.title)}</title>`);
  }
  for (const meta of fields.meta) {
    const attrs = Object.entries({
      ...(meta.name !== undefined ? { name: meta.name } : {}),
      ...(meta.property !== undefined ? { property: meta.property } : {}),
      content: meta.content,
    })
      .map(([key, value]) => `${key}="${escapeHtml(String(value))}"`)
      .join(" ");
    parts.push(`<meta ${attrs}>`);
  }
  for (const link of fields.link) {
    const attrs = Object.entries(link)
      .map(([key, value]) => `${key}="${escapeHtml(String(value))}"`)
      .join(" ");
    parts.push(`<link ${attrs}>`);
  }
  if (fields.canonical !== undefined) {
    parts.push(`<link rel="canonical" href="${escapeHtml(fields.canonical)}">`);
  }
  if (fields.robots !== undefined) {
    parts.push(`<meta name="robots" content="${escapeHtml(fields.robots)}">`);
  }
  for (const payload of fields.jsonLd) {
    parts.push(
      `<script type="application/ld+json">${serializeJsonLd(payload)}</script>`
    );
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

  const { tree, queryState } = await prepareQueryTree(
    (queryClient, state) =>
      composeTree(page.render(props), {
        layouts: options.layouts ?? [],
        pathname,
        url: pathname,
        session: ctx.session,
        params: { ...ctx.params, ...options.params },
        queryClient,
        queryState: state,
      }),
    options.queryRendering,
    options.stream === true,
    { headers: Object.fromEntries(ctx.request.headers) }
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
  const seed: HydrationSeed = {
    props,
    session: ctx.session,
    url: pathname,
    component,
    head: resolvedHead as unknown as Record<string, unknown>,
    ...(queryState !== undefined ? { query: queryState } : {}),
  };
  return documentResponse(options, head, tree, seed, clientScript);
}
