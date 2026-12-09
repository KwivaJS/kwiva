// SSR route pipeline — one matcher, per-route data, validated search,
// aggregated head, nested boundaries, envelope v2, and early hydration seed.

import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";

import {
  parseWithSchema,
  type StandardSchema,
} from "@kwiva/core/standard-schema";
import type { HttpContext, Middleware } from "@kwiva/http";
import { resolveMiddlewareRefs } from "@kwiva/http/shared";

import { composeTree } from "../pages/compose";
import {
  PageBadRequest,
  PageNotFound,
  PageRedirect,
  resolveHead,
  type PageHead,
} from "../pages/define-page";
import type { DiscoveredLayout } from "../pages/layout-resolution";
import { loadLayoutData } from "./layout-data";
import { mergeHead } from "./head-merge";
import { scopedRequest } from "./scoped-request";
import type { DiscoveredPage } from "../pages/pages";
import { matchRoute } from "../routing";
import type { RouteMatchResult, RouteTree } from "../routing";
import { assetTags } from "./assets";
import { documentEpilogue, documentPrologueWithSeed } from "./document";
import { prepareQueryTree } from "./query-render";
import { renderHead, renderNotFound, type RenderOptions } from "./renderer";
import { streamPage } from "./stream";
import type { HydrationSeed, RouteEnvelopeV2 } from "./types";
import {
  buildEnvelope,
  buildSeed,
  jsonEnvelope,
  notFoundEnvelope,
  redirectEnvelope,
} from "./route-envelope";

/** Options for the route-level renderer. */
export interface RenderRouteOptions extends RenderOptions {
  readonly tree: RouteTree;
  readonly pages: ReadonlyArray<DiscoveredPage>;
  /** Named groups for `page.middleware` refs (unknown refs fail loudly). */
  readonly middlewareGroups?: Record<string, Middleware[]>;
}

/** True when the client asked for the JSON envelope instead of a document. */
function wantsJson(ctx: HttpContext): boolean {
  return (
    ctx.request.headers.get("accept")?.includes("application/json") === true
  );
}

async function parseSearch(
  schema: StandardSchema | undefined,
  value: Record<string, unknown>
): Promise<Record<string, unknown>> {
  if (schema === undefined) return value;
  try {
    const parsed = await parseWithSchema(schema, value);
    return parsed as Record<string, unknown>;
  } catch {
    throw new PageBadRequest("Invalid search parameters");
  }
}

async function runMiddleware(
  ctx: HttpContext,
  steps: ReadonlyArray<Middleware | string>,
  groups: Record<string, Middleware[]> | undefined
): Promise<Response | null> {
  const resolved = resolveMiddlewareRefs(steps, groups);
  for (const middleware of resolved) {
    let continued = false;
    const result = await middleware.step(ctx, (extended) => {
      continued = true;
      if (extended !== undefined) Object.assign(ctx, extended);
      return undefined;
    });
    if (result instanceof Response) return result;
    if (!continued) {
      throw new Error(
        "UI middleware returned without calling next() or producing a Response"
      );
    }
  }
  return null;
}

function renderPageElement(
  entry: DiscoveredPage,
  props: unknown
): ReactElement | null {
  try {
    return entry.page.render(props as Record<string, unknown>);
  } catch (error: unknown) {
    const fallback = entry.page.errorComponent;
    if (fallback !== undefined) return fallback(error, () => {});
    return createElement("div", { role: "alert" }, "Something went wrong");
  }
}

interface LoadedRoute {
  readonly status: RouteEnvelopeV2["status"];
  readonly props: unknown;
  readonly search: Record<string, unknown>;
  readonly layoutData?: Readonly<Record<string, Record<string, unknown>>>;
  readonly redirect?: string;
  readonly notFound?: boolean;
}

async function loadRoute(
  ctx: HttpContext,
  entry: DiscoveredPage,
  layouts: ReadonlyArray<DiscoveredLayout> | undefined,
  pathname: string
): Promise<LoadedRoute> {
  let search: Record<string, unknown> = {};
  let status: RouteEnvelopeV2["status"] = 200;
  try {
    if (entry.page.beforeLoad !== undefined) await entry.page.beforeLoad(ctx);
    search = await parseSearch(
      entry.page.validateSearch as StandardSchema | undefined,
      Object.fromEntries(new URL(ctx.request.url).searchParams.entries())
    );
    Object.assign(ctx, { search });
    const layoutData = await loadLayoutData(ctx, layouts, pathname);
    if (layoutData !== undefined) Object.assign(ctx, { layoutData });
    return {
      status,
      props: entry.page.load === undefined ? {} : await entry.page.load(ctx),
      search,
      ...(layoutData !== undefined ? { layoutData } : {}),
    };
  } catch (error: unknown) {
    if (error instanceof PageRedirect)
      return {
        status: error.status as RouteEnvelopeV2["status"],
        props: {},
        search,
        redirect: error.path,
      };
    if (error instanceof PageNotFound)
      return { status: 404, props: {}, search, notFound: true };
    if (error instanceof PageBadRequest)
      return { status: 400, props: {}, search };
    throw error;
  }
}

function documentResponse(
  options: RenderRouteOptions,
  headHtml: string,
  tree: ReactElement | null,
  seed: HydrationSeed,
  clientScript: string,
  status: number = 200
): Promise<Response> {
  if (options.stream === true) {
    return streamPage({
      head: headHtml,
      tree,
      seed,
      clientScript,
      earlySeed: true,
      status,
      ...(options.extraScripts !== undefined
        ? { extraScripts: options.extraScripts }
        : {}),
      ...(options.onError !== undefined ? { onError: options.onError } : {}),
    });
  }
  const document = `${documentPrologueWithSeed(headHtml, seed)}${renderToString(tree)}${documentEpilogue(
    {
      seed,
      clientScript,
      ...(options.extraScripts !== undefined
        ? { extraScripts: options.extraScripts }
        : {}),
      omitSeed: true,
    }
  )}`;
  return Promise.resolve(
    new Response(document, {
      status,
      headers: { "content-type": "text/html; charset=utf-8" },
    })
  );
}

/** Resolve head markup and client script for a document response. */
function headAndScript(
  options: RenderRouteOptions,
  head: PageHead,
  pattern: string
): { headHtml: string; clientScript: string } {
  const tags =
    options.assets === undefined
      ? { head: "", script: undefined }
      : assetTags(options.assets, options.entry);
  return {
    headHtml: [renderHead(head, pattern), tags.head]
      .filter((part) => part !== "")
      .join("\n    "),
    clientScript: tags.script ?? options.clientScript ?? "/__kwiva/client.js",
  };
}

/** Not-found result: the HTML 404 shell for documents, the envelope for JSON. */
function notFoundResult(
  scoped: ReturnType<typeof scopedRequest>,
  options: RenderRouteOptions,
  pathname: string,
  leafId: string
): Response {
  return wantsJson(scoped.ctx)
    ? scoped.apply(jsonEnvelope(notFoundEnvelope(pathname, leafId), 404))
    : scoped.apply(
        renderNotFound(pathname, options.clientScript ?? "/__kwiva/client.js")
      );
}

/** Redirect/notFound control flow: a real document response or the envelope. */
function controlFlowResult(
  scoped: ReturnType<typeof scopedRequest>,
  options: RenderRouteOptions,
  pathname: string,
  leafId: string,
  loaded: LoadedRoute,
  match: RouteMatchResult
): Response {
  if (loaded.notFound === true) {
    return notFoundResult(scoped, options, pathname, leafId);
  }
  const json = wantsJson(scoped.ctx);
  const redirect = loaded.redirect as string;
  if (json) {
    const envelope = redirectEnvelope(
      pathname,
      leafId,
      loaded.status,
      loaded.search,
      redirect
    );
    return scoped.apply(
      jsonEnvelope(
        { ...envelope, pattern: match.pattern, params: match.params },
        loaded.status
      )
    );
  }
  return scoped.apply(
    new Response(null, {
      status: loaded.status,
      headers: { location: redirect },
    })
  );
}

/** Render a matched route for an HTTP request (document or envelope v2). */
export async function renderRoute(
  ctx: HttpContext,
  options: RenderRouteOptions
): Promise<Response> {
  const scoped = scopedRequest(ctx);
  const request = scoped.ctx;
  const pathname = new URL(request.request.url).pathname;
  const match = matchRoute(options.tree, pathname);
  if (match === null)
    return notFoundResult(scoped, options, pathname, "not-found");
  const leafId = match.matches.at(-1)?.node.id ?? "not-found";
  const entry = options.pages.find((page) => page.pattern === match.pattern);
  if (entry === undefined)
    return notFoundResult(scoped, options, pathname, leafId);
  Object.assign(request, { params: match.params });
  const blocked = await runMiddleware(
    request,
    entry.page.middleware,
    options.middlewareGroups
  );
  if (blocked !== null) return scoped.apply(blocked);

  const loaded = await loadRoute(request, entry, options.layouts, pathname);
  const { status, props, search, layoutData } = loaded;
  if (loaded.notFound === true || loaded.redirect !== undefined)
    return controlFlowResult(scoped, options, pathname, leafId, loaded, match);

  const head = mergeHead(
    options.layouts ?? [],
    resolveHead(entry.page, props as Record<string, unknown>)
  );
  const envelope = buildEnvelope(
    pathname,
    match.pattern,
    leafId,
    match.params,
    search,
    status,
    props,
    head,
    request.session,
    layoutData
  );
  if (wantsJson(request)) return scoped.apply(jsonEnvelope(envelope, status));

  const { headHtml, clientScript } = headAndScript(
    options,
    head,
    match.pattern
  );
  const { tree, queryState } = await prepareQueryTree(
    (queryClient, state) =>
      composeTree(renderPageElement(entry, props), {
        layouts: options.layouts ?? [],
        pathname,
        url: pathname,
        session: request.session,
        params: match.params,
        boundary: true,
        errorComponent: entry.page.errorComponent,
        queryClient,
        queryState: state,
        ...(layoutData !== undefined ? { layoutData } : {}),
      }),
    options.queryRendering,
    options.stream === true,
    { headers: Object.fromEntries(request.request.headers) }
  );
  const seed = buildSeed(
    pathname,
    match.pattern,
    leafId,
    props as Record<string, unknown>,
    request.session,
    head,
    queryState,
    layoutData
  );
  return documentResponse(options, headHtml, tree, seed, clientScript, status);
}

export { renderNotFound };
