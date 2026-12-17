// Soft-visit envelope reader — v2 with legacy v1 fields for one major.

import { isRecord } from "@kwivajs/core/guards";

import type { PageSnapshot } from "../render/types";

/** One matched route's data/error state in an envelope. */
export interface EnvelopeMatch {
  readonly id: string;
  readonly data?: unknown;
  readonly error?: { readonly name: string; readonly message: string };
  readonly boundary?: RouteBoundary;
}

/** Which local boundary renders a non-200 envelope. */
export type RouteBoundary = "error" | "notFound" | "pending";

/** One visit's envelope (v2 with legacy v1 fields). */
export interface PageEnvelope extends PageSnapshot {
  component: string;
  url: string;
  props: Record<string, unknown>;
  head?: Record<string, unknown>;
  version?: 2;
  status?: 200 | 302 | 400 | 404 | 500;
  routeId?: string;
  pattern?: string;
  params?: Record<string, string>;
  search?: Record<string, unknown>;
  matches?: ReadonlyArray<EnvelopeMatch>;
  redirect?: string;
  session?: unknown;
}

/** Normalize a JSON body into a v2 (or legacy v1) page envelope. */
function parseEnvelope(value: unknown, status: number): PageEnvelope {
  if (!isRecord(value)) throw new Error("invalid page envelope");
  const hasComponent = typeof value["component"] === "string";
  const v2 = value["version"] === 2;
  if (!v2 && !hasComponent) throw new Error("invalid page envelope");
  if (typeof value["url"] !== "string")
    throw new Error("invalid page envelope");
  const props = isRecord(value["props"]) ? value["props"] : undefined;
  const matches = Array.isArray(value["matches"])
    ? (value["matches"] as EnvelopeMatch[])
    : undefined;
  const data = matches?.find((entry) => entry?.data !== undefined)?.data;
  const layoutData = isRecord(value["layoutData"])
    ? (value["layoutData"] as Record<string, Record<string, unknown>>)
    : undefined;
  const layouts = Array.isArray(value["layouts"])
    ? value["layouts"].filter(
        (entry): entry is string => typeof entry === "string"
      )
    : undefined;
  return {
    component:
      typeof value["component"] === "string"
        ? value["component"]
        : typeof value["pattern"] === "string"
          ? value["pattern"]
          : "",
    url: value["url"],
    props: (props ?? (isRecord(data) ? data : {})) as Record<string, unknown>,
    ...(isRecord(value["head"]) ? { head: value["head"] } : {}),
    ...(v2 ? { version: 2 as const } : {}),
    ...(v2 || status !== 200
      ? {
          status:
            typeof value["status"] === "number"
              ? (value["status"] as PageEnvelope["status"])
              : (status as PageEnvelope["status"]),
        }
      : {}),
    ...(typeof value["routeId"] === "string"
      ? { routeId: value["routeId"] }
      : {}),
    ...(typeof value["pattern"] === "string"
      ? { pattern: value["pattern"] }
      : {}),
    ...(isRecord(value["params"])
      ? { params: value["params"] as Record<string, string> }
      : {}),
    ...(isRecord(value["search"])
      ? { search: value["search"] as Record<string, unknown> }
      : {}),
    ...(matches !== undefined ? { matches } : {}),
    ...(layoutData !== undefined ? { layoutData } : {}),
    ...(layouts !== undefined ? { layouts } : {}),
    ...(typeof value["redirect"] === "string"
      ? { redirect: value["redirect"] }
      : {}),
    ...("session" in value ? { session: value["session"] } : {}),
  };
}

/** Fetch the JSON envelope for a soft visit (v2 or legacy v1). */
export async function fetchEnvelope(
  url: string,
  options: { signal?: AbortSignal } = {}
): Promise<PageEnvelope> {
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    credentials: "same-origin",
    ...(options.signal !== undefined ? { signal: options.signal } : {}),
  });
  let value: unknown;
  try {
    value = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(
        `visit to "${url}" failed with status ${String(response.status)}`
      );
    }
    throw new Error(`invalid page envelope from "${url}"`);
  }
  let envelope: PageEnvelope;
  try {
    envelope = parseEnvelope(value, response.status);
  } catch {
    throw new Error(`invalid page envelope from "${url}"`);
  }
  const status = envelope.status ?? response.status;
  if (
    !response.ok &&
    status !== 400 &&
    status !== 404 &&
    status !== 500 &&
    status !== 302
  ) {
    throw new Error(
      `visit to "${url}" failed with status ${String(response.status)}`
    );
  }
  return envelope;
}
