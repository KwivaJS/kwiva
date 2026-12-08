// Envelope/seed builders for the route renderer. Kept in one module so the
// v2 wire shapes cannot drift between the JSON and document representations.

import type { HttpContext } from "@kwiva/http";

import type { PageHead } from "../pages/define-page";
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

/** v2 envelope for a redirect control flow. */
export function redirectEnvelope(
  pathname: string,
  routeId: string,
  status: RouteEnvelopeV2["status"],
  search: Record<string, unknown>,
  redirect: string
): RouteEnvelopeV2 {
  return {
    version: 2,
    status,
    url: pathname,
    routeId,
    pattern: pathname,
    params: {},
    search,
    head: {},
    matches: [],
    redirect,
  };
}

/** Build the v2 envelope for a successfully loaded route. */
export function buildEnvelope(
  pathname: string,
  pattern: string,
  leafId: string,
  params: Record<string, string>,
  search: Record<string, unknown>,
  status: RouteEnvelopeV2["status"],
  props: unknown,
  head: PageHead,
  session: HttpContext["session"],
  layoutData?: Readonly<Record<string, Record<string, unknown>>>
): RouteEnvelopeV2 {
  return {
    version: 2,
    status,
    url: pathname,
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
  };
}

/** Build the early hydration seed for a document response. */
export function buildSeed(
  pathname: string,
  pattern: string,
  leafId: string,
  props: Record<string, unknown>,
  session: HttpContext["session"],
  head: PageHead,
  queryState?: unknown,
  layoutData?: Readonly<Record<string, Record<string, unknown>>>
): HydrationSeed {
  return {
    version: 2,
    url: pathname,
    component: pattern,
    props,
    session,
    head: head as unknown as Record<string, unknown>,
    matches: { [leafId]: props },
    ...(queryState !== undefined ? { query: queryState } : {}),
    ...(layoutData !== undefined ? { layoutData } : {}),
  };
}
