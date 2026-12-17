// Renderer helpers shared by the SSR pipeline (M4, batch 4.6).
//
// There is ONE render pipeline: `renderRoute` in `./route` matches the
// request against the page tree, runs middleware / search validation /
// loaders, and produces the document, the v2 envelope, or a control-flow
// response. `renderPage` is a deprecated alias over that path
// (`./page-route`); this module keeps the pieces both entries share:
// render options, `<head>` markup and the HTML 404 shell.

import { escapeHtml } from "@kwivajs/core/html";

import { resolveHead } from "../pages/define-page";
import type { DiscoveredLayout } from "../pages/layout-resolution";
import { renderDocument } from "./document";
import { normalizeHead, serializeJsonLd } from "./head-fields";
import type { AssetManifest } from "./assets";
import type { QueryRendering } from "./types";

export type {
  HydrationSeed,
  QueryRendering,
  RouteDataEntry,
  RouteEnvelopeV2,
} from "./types";

/** Options for the SSR pipeline (`renderRoute` / the pages controller). */
export interface RenderOptions {
  /** Discovered layout modules (`src/ui/layouts/`). */
  layouts?: ReadonlyArray<DiscoveredLayout>;
  /** Client bundle URL (default `/__kwiva/client.js`). */
  clientScript?: string;
  /** Extra script URLs (dev reload client, analytics, …). */
  extraScripts?: ReadonlyArray<string>;
  /** Route pattern override for the deprecated single-page `renderPage` entry. */
  pattern?: string;
  /** Params from a caller that already matched (merged over the tree match). */
  params?: Record<string, string>;
  /** Emit the document as a stream instead of a single string. */
  stream?: boolean;
  /** Asset manifest (entry script + styles come from the build). */
  assets?: AssetManifest;
  /** Entry name inside `assets` (default `client`). */
  entry?: string;
  /** Observe streaming render errors (forwarded to React's `onError`). */
  onError?: (error: unknown) => void;
  /** `<html lang>` value for the document shell. */
  lang?: string;
  /** Extra `<body>` attributes (trusted HTML). */
  bodyAttributes?: string;
  /**
   * Automatic SSR query-cache hydration seam (supplied by `@kwivajs/client`).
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
  clientScript = "/__kwiva/client.js",
  nonce?: string
): Response {
  const body = renderDocument({
    head: "<title>Not found</title>",
    body: `<main><h1>404</h1><p>No page matches <code>${escapeHtml(url)}</code>.</p></main>`,
    seed: { props: null, session: null },
    clientScript,
    ...(nonce !== undefined ? { nonce } : {}),
  });
  return new Response(body, {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
