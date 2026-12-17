// SSR route pipeline — one matcher, per-route data, validated search,
// aggregated head, nested boundaries, envelope v2, and early hydration seed.

import { createElement, type ComponentType, type ReactElement } from "react";

import {
  parseWithSchema,
  type StandardSchema,
} from "@kwivajs/core/standard-schema";
import type { HttpContext, Middleware } from "@kwivajs/http";
import { cspNonceFor, resolveMiddlewareRefs } from "@kwivajs/http/shared";

import { composeTree } from "../pages/compose";
import { badRequest, resolveHead, type PageHead } from "../pages/define-page";
import {
  matchLayouts,
  resolveLayouts,
  type DiscoveredLayout,
  type ResolvedLayout,
} from "../pages/layout-resolution";
import { loadLayoutData } from "./layout-data";
import { mergeHead } from "./head-merge";
import { requestUrlOf, scopedRequest } from "./scoped-request";
import type { DiscoveredPage } from "../pages/pages";
import { matchRoute } from "../routing";
import type { RouteMatchResult, RouteTree } from "../routing";
import { documentResponse } from "./document-response";
import { headAndScript } from "./head-and-script";
import { wantsJson } from "./negotiation";
import { prepareQueryTree } from "./query-render";
import { renderNotFound, type RenderOptions } from "./renderer";
import type { RouteEnvelopeV2 } from "./types";
import {
  buildEnvelope,
  buildSeed,
  controlFlowOf,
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

async function parseSearch(
  schema: StandardSchema | undefined,
  value: Record<string, unknown>
): Promise<Record<string, unknown>> {
  if (schema === undefined) return value;
  try {
    const parsed = await parseWithSchema(schema, value);
    return parsed as Record<string, unknown>;
  } catch {
    throw badRequest("Invalid search parameters");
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

/**
 * Render a page as a component element (not an eager call): the page gets its
 * own fiber, so hooks work and the route ErrorBoundary can catch its errors.
 */
function renderPageElement(
  entry: DiscoveredPage,
  props: unknown
): ReactElement | null {
  return createElement(
    entry.page.render as ComponentType<Record<string, unknown>>,
    props as Record<string, unknown>
  );
}

interface LoadedRoute {
  readonly status: RouteEnvelopeV2["status"];
  readonly props: unknown;
  readonly search: Record<string, unknown>;
  readonly layoutData?: Readonly<Record<string, Record<string, unknown>>>;
  readonly redirect?: string;
  readonly notFound?: boolean;
  /** Middleware short-circuit response, applied as-is. */
  readonly response?: Response;
}

async function loadRoute(
  ctx: HttpContext,
  entry: DiscoveredPage,
  layouts: ReadonlyArray<DiscoveredLayout> | undefined,
  pathname: string,
  middlewareGroups: Record<string, Middleware[]> | undefined,
  resolvedLayouts?: ReadonlyArray<ResolvedLayout>
): Promise<LoadedRoute> {
  let search: Record<string, unknown> = {};
  const status: RouteEnvelopeV2["status"] = 200;
  try {
    const blocked = await runMiddleware(
      ctx,
      entry.page.middleware,
      middlewareGroups
    );
    if (blocked !== null) {
      return { status, props: {}, search, response: blocked };
    }
    search = await parseSearch(
      entry.page.validateSearch as StandardSchema | undefined,
      Object.fromEntries(new URL(ctx.request.url).searchParams.entries())
    );
    Object.assign(ctx, { search });
    if (entry.page.beforeLoad !== undefined) await entry.page.beforeLoad(ctx);
    const layoutData = await loadLayoutData(
      ctx,
      layouts,
      pathname,
      resolvedLayouts
    );
    if (layoutData !== undefined) Object.assign(ctx, { layoutData });
    return {
      status,
      props: entry.page.load === undefined ? {} : await entry.page.load(ctx),
      search,
      ...(layoutData !== undefined ? { layoutData } : {}),
    };
  } catch (error: unknown) {
    const flow = controlFlowOf(error);
    if (flow === undefined) throw error;
    return {
      status: flow.status,
      props: {},
      search,
      ...(flow.redirect !== undefined ? { redirect: flow.redirect } : {}),
      ...(flow.notFound === true ? { notFound: true } : {}),
    };
  }
}

/** Not-found result: the HTML 404 shell for documents, the envelope for JSON. */
function notFoundResult(
  scoped: ReturnType<typeof scopedRequest>,
  options: RenderRouteOptions,
  leafId: string
): Response {
  const { pathname, url } = requestUrlOf(scoped.ctx);
  const clientScript = options.clientScript ?? "/__kwiva/client.js";
  return wantsJson(scoped.ctx)
    ? scoped.apply(jsonEnvelope(notFoundEnvelope(url, leafId), 404))
    : scoped.apply(
        renderNotFound(pathname, clientScript, cspNonceFor(scoped.ctx))
      );
}

/** Redirect/notFound control flow: a real document response or the envelope. */
function controlFlowResult(
  scoped: ReturnType<typeof scopedRequest>,
  options: RenderRouteOptions,
  leafId: string,
  loaded: LoadedRoute,
  match: RouteMatchResult
): Response {
  if (loaded.notFound === true) {
    return notFoundResult(scoped, options, leafId);
  }
  const json = wantsJson(scoped.ctx);
  const redirect = loaded.redirect as string;
  if (json) {
    const { url } = requestUrlOf(scoped.ctx);
    const envelope = redirectEnvelope(
      url,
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

/** Inputs for one document render after the route has loaded. */
interface DocumentResultInput {
  readonly options: RenderRouteOptions;
  readonly request: HttpContext;
  readonly entry: DiscoveredPage;
  readonly pathname: string;
  /** Full request URL (pathname + search) for the seed and layout props. */
  readonly url: string;
  /** Layout chain resolved once for this request. */
  readonly resolvedLayouts: ReadonlyArray<ResolvedLayout>;
  readonly pattern: string;
  readonly leafId: string;
  readonly head: PageHead;
  readonly props: unknown;
  readonly search: Record<string, unknown>;
  readonly status: RouteEnvelopeV2["status"];
  readonly layoutData?: Readonly<Record<string, Record<string, unknown>>>;
  /** Layout chain paths (root → deepest) for client-side composition. */
  readonly layouts?: readonly string[];
}

/** Compose the page tree and produce the buffered/streamed document response. */
async function documentResult(input: DocumentResultInput): Promise<Response> {
  const {
    options,
    request,
    entry,
    pathname,
    url,
    resolvedLayouts,
    pattern,
    leafId,
    head,
    props,
    search,
    status,
    layoutData,
    layouts,
  } = input;
  const { headHtml, clientScript } = headAndScript(options, head, pattern);
  const { tree, queryState } = await prepareQueryTree(
    (queryClient, state) =>
      composeTree(renderPageElement(entry, props), {
        layouts: options.layouts ?? [],
        resolvedLayouts,
        pathname,
        url,
        session: request.session,
        params: request.params,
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
  const seed = buildSeed({
    url,
    pattern,
    routeId: leafId,
    props: props as Record<string, unknown>,
    search,
    session: request.session,
    head,
    ...(queryState !== undefined ? { queryState } : {}),
    ...(layoutData !== undefined ? { layoutData } : {}),
    ...(layouts !== undefined && layouts.length > 0 ? { layouts } : {}),
  });
  return documentResponse(
    {
      ...(options.stream === true ? { stream: true } : {}),
      ...(options.extraScripts !== undefined
        ? { extraScripts: options.extraScripts }
        : {}),
      // Render errors are always observable: caller hook first, app logger next.
      onError:
        options.onError ??
        ((error: unknown) => {
          request.logger?.error("ui render error", {
            error: error instanceof Error ? error.message : String(error),
          });
        }),
      signal: request.request.signal,
      ...(options.lang !== undefined ? { lang: options.lang } : {}),
      ...(options.bodyAttributes !== undefined
        ? { bodyAttributes: options.bodyAttributes }
        : {}),
    },
    headHtml,
    tree,
    seed,
    clientScript,
    status,
    cspNonceFor(request)
  );
}

/** Render a matched route for an HTTP request (document or envelope v2). */
export async function renderRoute(
  ctx: HttpContext,
  options: RenderRouteOptions
): Promise<Response> {
  const scoped = scopedRequest(ctx);
  const request = scoped.ctx;
  // The representation depends on Accept, so every page response is cache-safe.
  request.header("vary", "Accept");
  const { pathname, url } = requestUrlOf(request);
  const match = matchRoute(options.tree, pathname);
  if (match === null) return notFoundResult(scoped, options, "not-found");
  const leafId = match.matches.at(-1)?.node.id ?? "not-found";
  const entry = options.pages.find((page) => page.pattern === match.pattern);
  if (entry === undefined) return notFoundResult(scoped, options, leafId);
  Object.assign(request, {
    params: { ...request.params, ...match.params, ...options.params },
  });
  const treeLayouts =
    options.layouts === undefined ? [] : matchLayouts(match, options.layouts);
  // Trees without layout nodes (the single-page entry, hand-built trees) keep
  // the URL-prefix fallback; generated trees always carry their chain.
  const resolvedLayouts =
    treeLayouts.length === 0 && options.layouts !== undefined
      ? resolveLayouts(pathname, options.layouts)
      : treeLayouts;
  const loaded = await loadRoute(
    request,
    entry,
    options.layouts,
    pathname,
    options.middlewareGroups,
    resolvedLayouts
  );
  if (loaded.response !== undefined) return scoped.apply(loaded.response);
  const { status, props, search, layoutData } = loaded;
  if (loaded.notFound === true || loaded.redirect !== undefined)
    return controlFlowResult(scoped, options, leafId, loaded, match);

  const head = mergeHead(
    options.layouts ?? [],
    resolveHead(entry.page, props as Record<string, unknown>),
    pathname,
    resolvedLayouts
  );
  const envelope = buildEnvelope(
    url,
    match.pattern,
    leafId,
    request.params,
    search,
    status,
    props,
    head,
    request.session,
    layoutData,
    resolvedLayouts.map((layout) => layout.path)
  );
  if (wantsJson(request)) return scoped.apply(jsonEnvelope(envelope, status));

  return scoped.apply(
    await documentResult({
      options,
      request,
      entry,
      pathname,
      url,
      resolvedLayouts,
      pattern: match.pattern,
      leafId,
      head,
      props,
      search,
      status,
      layouts: resolvedLayouts.map((layout) => layout.path),
      ...(layoutData !== undefined ? { layoutData } : {}),
    })
  );
}

export { renderNotFound };
