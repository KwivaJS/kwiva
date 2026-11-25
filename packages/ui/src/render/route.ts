// SSR route pipeline — one matcher, per-route data, validated search,
// aggregated head, nested boundaries, envelope v2, and early hydration seed.

import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";

import {
  parseWithSchema,
  type StandardSchema,
} from "@kwiva/core/standard-schema";
import type { HttpContext, Middleware } from "@kwiva/http";

import { ErrorBoundary } from "../pages/error-boundary";
import {
  PageBadRequest,
  PageNotFound,
  PageRedirect,
  resolveHead,
  type PageHead,
} from "../pages/define-page";
import {
  resolveLayouts,
  type DiscoveredLayout,
  type LayoutProps,
} from "../pages/layout-resolution";
import type { DiscoveredPage } from "../pages/pages";
import { matchRoute } from "../routing";
import type { RouteTree } from "../routing";
import { assetTags } from "./assets";
import { documentEpilogue, documentPrologueWithSeed } from "./document";
import { renderHead, renderNotFound, type RenderOptions } from "./renderer";
import { streamPage } from "./stream";
import type { HydrationSeed, RouteDataEntry, RouteEnvelopeV2 } from "./types";

/** Options for the route-level renderer. */
export interface RenderRouteOptions extends RenderOptions {
  readonly tree: RouteTree;
  readonly pages: ReadonlyArray<DiscoveredPage>;
}

function searchObject(ctx: HttpContext): Record<string, unknown> {
  const url = new URL(ctx.request.url);
  return Object.fromEntries(url.searchParams.entries());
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
  steps: ReadonlyArray<Middleware | string>
): Promise<Response | null> {
  for (const ref of steps) {
    // Named refs resolve against the boot middleware registry in V3.
    if (typeof ref === "string") continue;
    const result = await ref.step(ctx, (extended) => {
      if (extended !== undefined) Object.assign(ctx, extended);
      return Promise.resolve();
    });
    if (result instanceof Response) return result;
  }
  return null;
}

function mergeHead(
  layouts: readonly DiscoveredLayout[],
  pageHead: PageHead
): PageHead {
  const head: PageHead = { ...pageHead };
  const extra: Array<{
    readonly name?: string;
    readonly property?: string;
    readonly content: string;
  }> = [];
  for (const layout of layouts) {
    const value = layout.module["head"];
    if (value === undefined || value === null || typeof value !== "object")
      continue;
    const candidate = value as PageHead;
    if (head.title === undefined && candidate.title !== undefined)
      head.title = candidate.title;
    if (head.canonical === undefined && candidate.canonical !== undefined)
      head.canonical = candidate.canonical;
    if (head.robots === undefined && candidate.robots !== undefined)
      head.robots = candidate.robots;
    if (candidate.meta !== undefined) extra.push(...candidate.meta);
  }
  if (head.meta !== undefined) extra.push(...head.meta);
  if (extra.length > 0) head.meta = extra;
  return head;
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

function composeTree(
  entry: DiscoveredPage,
  props: unknown,
  pathname: string,
  session: HttpContext["session"],
  params: Record<string, string>,
  layouts: readonly DiscoveredLayout[]
): ReactElement {
  let tree: ReactElement = createElement(ErrorBoundary, {
    children: renderPageElement(entry, props),
    fallback: (error: unknown, reset: () => void) =>
      entry.page.errorComponent?.(error, reset) ??
      createElement("div", { role: "alert" }, "Something went wrong"),
  });
  for (const layout of [...resolveLayouts(pathname, layouts)].reverse()) {
    const layoutProps: LayoutProps = {
      children: tree,
      session,
      url: pathname,
      params,
    };
    tree = createElement(layout.component, layoutProps);
  }
  return tree;
}

function jsonEnvelope(envelope: RouteEnvelopeV2, status: number): Response {
  // Legacy v1 fields stay alongside v2 for one major so existing soft-nav
  // clients keep working while the router runtime migrates.
  const legacy = {
    component: envelope.pattern,
    props: envelope.matches[0]?.data ?? {},
    head: envelope.head,
    url: envelope.url,
  };
  return Response.json({ ...legacy, ...envelope }, { status });
}

interface LoadedRoute {
  readonly status: RouteEnvelopeV2["status"];
  readonly props: unknown;
  readonly search: Record<string, unknown>;
  readonly redirect?: string;
  readonly notFound?: boolean;
}

async function loadRoute(
  ctx: HttpContext,
  entry: DiscoveredPage
): Promise<LoadedRoute> {
  let search: Record<string, unknown> = {};
  let status: RouteEnvelopeV2["status"] = 200;
  try {
    if (entry.page.beforeLoad !== undefined) await entry.page.beforeLoad(ctx);
    search = await parseSearch(
      entry.page.validateSearch as StandardSchema | undefined,
      searchObject(ctx)
    );
    Object.assign(ctx, { search });
    return {
      status,
      props: entry.page.load === undefined ? {} : await entry.page.load(ctx),
      search,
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
  tree: ReactElement,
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

/** Render a matched route for an HTTP request (document or envelope v2). */
export async function renderRoute(
  ctx: HttpContext,
  options: RenderRouteOptions
): Promise<Response> {
  const url = new URL(ctx.request.url);
  const pathname = url.pathname;
  const match = matchRoute(options.tree, pathname);
  if (match === null) {
    return jsonEnvelope(notFoundEnvelope(pathname), 404);
  }
  const leafId = match.matches.at(-1)?.node.id ?? "not-found";
  const entry = options.pages.find((page) => page.pattern === match.pattern);
  if (entry === undefined) {
    return jsonEnvelope(notFoundEnvelope(pathname, leafId), 404);
  }
  Object.assign(ctx, { params: match.params });
  const blocked = await runMiddleware(ctx, entry.page.middleware);
  if (blocked !== null) return blocked;

  const loaded = await loadRoute(ctx, entry);
  const { status, props, search } = loaded;
  if (loaded.notFound === true) {
    return jsonEnvelope(notFoundEnvelope(pathname, leafId), 404);
  }
  if (loaded.redirect !== undefined) {
    return jsonEnvelope(
      {
        version: 2,
        status: status,
        url: pathname,
        routeId: leafId,
        pattern: match.pattern,
        params: match.params,
        search,
        head: {},
        matches: [],
        redirect: loaded.redirect,
      },
      status
    );
  }

  const pageProps = props as Record<string, unknown>;
  const head = mergeHead(
    options.layouts ?? [],
    resolveHead(entry.page, pageProps)
  );
  const matches: RouteDataEntry[] = [
    {
      id: leafId,
      ...(status === 400 ? { boundary: "error" as const } : { data: props }),
    },
  ];
  const envelope: RouteEnvelopeV2 = {
    version: 2,
    status,
    url: pathname,
    routeId: leafId,
    pattern: match.pattern,
    params: match.params,
    search,
    head: head as unknown as Record<string, unknown>,
    matches,
    ...(ctx.session !== undefined ? { session: ctx.session } : {}),
  };
  if (
    ctx.request.headers.get("accept")?.includes("application/json") === true
  ) {
    return jsonEnvelope(envelope, status);
  }

  const tags =
    options.assets === undefined
      ? { head: "", script: undefined }
      : assetTags(options.assets, options.entry);
  const headHtml = [renderHead(head, match.pattern), tags.head]
    .filter((part) => part !== "")
    .join("\n    ");
  const clientScript =
    tags.script ?? options.clientScript ?? "/__kwiva/client.js";
  const tree = composeTree(
    entry,
    props,
    pathname,
    ctx.session,
    match.params,
    options.layouts ?? []
  );
  const seed: HydrationSeed = {
    version: 2,
    url: pathname,
    component: match.pattern,
    props: props as Record<string, unknown>,
    session: ctx.session,
    head: head as unknown as Record<string, unknown>,
    matches: { [leafId]: props },
  };
  return documentResponse(options, headHtml, tree, seed, clientScript, status);
}

function notFoundEnvelope(
  pathname: string,
  routeId = "not-found"
): RouteEnvelopeV2 {
  return {
    version: 2,
    status: 404,
    url: pathname,
    routeId,
    pattern: "/404",
    params: {},
    search: {},
    head: { title: "Not found" },
    matches: [{ id: routeId, boundary: "notFound" }],
  };
}

export { renderNotFound };
