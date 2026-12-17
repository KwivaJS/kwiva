// Error page shell — server-rendered failure document (R2b Wave 3).
//
// `renderErrorPage` is the fallback for route-level `onError` handlers; the
// client-side `ErrorBoundary` (`pages/error-boundary`) handles render errors
// after hydration.

import { escapeHtml } from "@kwivajs/core/html";

import { renderDocument } from "./document";

export interface ErrorPageOptions {
  /** Document title (default `<status> <title>`). */
  readonly title?: string;
  /** Extra detail shown under the heading (escaped). */
  readonly detail?: string;
  /** Client bundle URL (default `/__kwiva/client.js`). */
  readonly clientScript?: string;
  /** `Retry` link target (default `/`). */
  readonly homeHref?: string;
}

/** Minimal HTML error document (no React, always available). */
export function renderErrorPage(
  status: number,
  message: string,
  options: ErrorPageOptions = {}
): Response {
  const title = options.title ?? (status === 404 ? "Not found" : "Error");
  const home = options.homeHref ?? "/";
  const body = `<main><h1>${String(status)}</h1><p>${escapeHtml(message)}</p>${
    options.detail === undefined
      ? ""
      : `<pre>${escapeHtml(options.detail)}</pre>`
  }<p><a href="${escapeHtml(home)}">Back home</a></p></main>`;
  return new Response(
    renderDocument({
      head: `<title>${escapeHtml(title)}</title>`,
      body,
      seed: { props: null, session: null },
      clientScript: options.clientScript ?? "/__kwiva/client.js",
    }),
    {
      status,
      headers: { "content-type": "text/html; charset=utf-8" },
    }
  );
}
