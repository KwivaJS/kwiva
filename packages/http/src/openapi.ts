// OpenAPI — spec rendering from the route manifest (11-server.md#openapi).
//
// Rendered at boot from the manifest IR, not by visiting routes. Covers
// paths, verbs, operation ids, and route metadata; WS routes are listed
// under `x-kwiva-websocket` (no HTTP operation). Standard-Schema → JSON
// Schema conversion is intentionally out of scope for M3 (no schema
// sections emitted); model-derived schemas land with the M4 toolchain.

import { Elysia } from "elysia";

import type { ManifestEntry } from "./manifest";

export interface OpenAPIOptions {
  title?: string;
  version?: string;
}

/** Render an OpenAPI 3.1 document from the route manifest. */
export function renderOpenAPI(
  manifest: ManifestEntry[],
  options: OpenAPIOptions = {}
): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  const websockets: Array<{ routeId: string; path: string }> = [];
  for (const route of manifest) {
    if (route.method === "WS") {
      websockets.push({
        routeId: route.routeId ?? "unknown",
        path: route.fullPath,
      });
      continue;
    }
    const path = route.fullPath.replace(/:([^/]+)/g, "{$1}");
    const operation: Record<string, unknown> = {
      operationId: route.routeId,
      ...(route.summary !== undefined ? { summary: route.summary } : {}),
      ...(route.tags !== undefined ? { tags: route.tags } : {}),
      ...(route.deprecated === true ? { deprecated: true } : {}),
      ...route.openAPI,
      responses: { default: { description: "Response" } },
    };
    (paths[path] ??= {})[route.method.toLowerCase()] = operation;
  }
  const document: Record<string, unknown> = {
    openapi: "3.1.0",
    info: {
      title: options.title ?? "Kwiva API",
      version: options.version ?? "0.0.0",
    },
    paths,
  };
  if (websockets.length > 0) document["x-kwiva-websockets"] = websockets;
  return document;
}

const DOCS_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>Kwiva API docs</title></head>
<body><h1>Kwiva API docs</h1><p>Spec: <a href="/openapi.json">/openapi.json</a></p></body></html>`;

/** Serve `/openapi.json` + `/docs` from a rendered manifest. */
export function mountOpenAPI(
  app: Elysia,
  manifest: ManifestEntry[],
  options: OpenAPIOptions = {}
): void {
  const spec = renderOpenAPI(manifest, options);
  const get = (
    app as unknown as { get: (path: string, handler: () => unknown) => void }
  ).get;
  get.call(app, "/openapi.json", () => spec);
  get.call(
    app,
    "/docs",
    () => new Response(DOCS_HTML, { headers: { "content-type": "text/html" } })
  );
}
