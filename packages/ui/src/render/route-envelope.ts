// Envelope/seed builders for the route renderer. Kept in one module so the
// v2 wire shapes cannot drift between the JSON and document representations.

import type { HttpContext } from "@kwivajs/http";

import {
  PageBadRequest,
  PageNotFound,
  PageRedirect,
  type PageHead,
} from "../pages/define-page";
import type { HydrationSeed, RouteEnvelopeV2 } from "./types";

/** JSON response carrying v2 fields plus legacy v1 aliases. */
export function jsonEnvelope(
  envelope: RouteEnvelopeV2,
  status: number
): Response {
  const legacy = {
    component: envelope.pattern,
    props: envelope.matches[0]?.data ?? {},
    head: envelope.head,
    url: envelope.url,
  };
  return Response.json({ ...legacy, ...envelope }, { status });
}

/** v2 envelope for an unmatched route or a notFound control flow. */
export function notFoundEnvelope(
  url: string,
  routeId = "not-found"
): RouteEnvelopeV2 {
  return {
    version: 2,
    status: 404,
    url,
    routeId,
    pattern: "/404",
    params: {},
    search: {},
    head: { title: "Not found" },
    matches: [{ id: routeId, boundary: "notFound" }],
  };
}

/** v2 envelope for a redirect control flow. */
export function redirectEnvelope(
  url: string,
  routeId: string,
  status: RouteEnvelopeV2["status"],
  search: Record<string, unknown>,
  redirect: string
): RouteEnvelopeV2 {
  return {
    version: 2,
    status,
    url,
    routeId,
    pattern: url,
    params: {},
    search,
    head: {},
    matches: [],
    redirect,
  };
}

/** The HTTP outcome of a control-flow error, or `undefined` for real errors. */
export interface ControlFlow {
  readonly status: RouteEnvelopeV2["status"];
  readonly redirect?: string;
  readonly notFound?: boolean;
}

/**
 * Map a `redirect()` / `notFound()` / `badRequest()` throw to its HTTP
 * outcome. Real errors return `undefined` and keep propagating.
 */
export function controlFlowOf(error: unknown): ControlFlow | undefined {
  if (error instanceof PageRedirect) {
    return {
      status: error.status as RouteEnvelopeV2["status"],
      redirect: error.path,
    };
  }
  if (error instanceof PageNotFound) return { status: 404, notFound: true };
  if (error instanceof PageBadRequest) return { status: 400 };
  return undefined;
}

/** Build the v2 envelope for a successfully loaded route. */
export function buildEnvelope(
  url: string,
  pattern: string,
  leafId: string,
  params: Record<string, string>,
  search: Record<string, unknown>,
  status: RouteEnvelopeV2["status"],
  props: unknown,
  head: PageHead,
  session: HttpContext["session"],
  layoutData?: Readonly<Record<string, Record<string, unknown>>>,
  layoutPaths?: readonly string[]
): RouteEnvelopeV2 {
  return {
    version: 2,
    status,
    url,
    routeId: leafId,
    pattern,
    params,
    search,
    head: head as unknown as Record<string, unknown>,
    matches: [
      {
        id: leafId,
        ...(status === 400 ? { boundary: "error" as const } : { data: props }),
      },
    ],
    ...(session !== undefined ? { session } : {}),
    ...(layoutData !== undefined ? { layoutData } : {}),
    ...(layoutPaths !== undefined && layoutPaths.length > 0
      ? { layouts: layoutPaths }
      : {}),
  };
}

/** Inputs for the document hydration seed. */
export interface BuildSeedInput {
  /** Current URL (pathname + search). */
  readonly url: string;
  /** Matched route pattern. */
  readonly pattern: string;
  readonly routeId: string;
  readonly props: Record<string, unknown>;
  /** Validated search, so the first paint sees the same values as a visit. */
  readonly search: Record<string, unknown>;
  readonly session: HttpContext["session"];
  readonly head: PageHead;
  readonly queryState?: unknown;
  readonly layoutData?: Readonly<Record<string, Record<string, unknown>>>;
  /** Layout chain paths (root → deepest) for client composition. */
  readonly layouts?: readonly string[];
}

/** Build the early hydration seed for a document response. */
export function buildSeed(input: BuildSeedInput): HydrationSeed {
  return {
    version: 2,
    url: input.url,
    component: input.pattern,
    props: input.props,
    search: input.search,
    session: input.session,
    head: input.head as unknown as Record<string, unknown>,
    matches: { [input.routeId]: input.props },
    ...(input.queryState !== undefined ? { query: input.queryState } : {}),
    ...(input.layoutData !== undefined ? { layoutData: input.layoutData } : {}),
    ...(input.layouts !== undefined && input.layouts.length > 0
      ? { layouts: input.layouts }
      : {}),
  };
}
