// Shared renderer types.

import type { Session } from "@kwivajs/core";

/**
 * Internal contract for the fields the hydration seed, the soft-visit envelope
 * and the live page state all agree on. Transport-specific fields (`version`,
 * `matches`, `query`, `props`, `status`, …) stay on their owning interfaces so
 * no observable shape changes. Not re-exported from the public barrels.
 */
export interface PageSnapshot {
  /** Current URL (pathname + search). Legacy seeds may omit it. */
  readonly url?: string;
  /** Resolved head, opaque on the wire. */
  readonly head?: Record<string, unknown>;
  /** Auth session placeholder; consumers narrow it to `Session | null`. */
  session?: unknown;
  /** Matched route identity (v2) and pattern. */
  readonly routeId?: string;
  readonly pattern?: string;
  /** Matched path params and validated search. */
  readonly params?: Record<string, string>;
  readonly search?: Record<string, unknown>;
  /** Per-layout loader results keyed by discovered layout path. */
  readonly layoutData?: Readonly<Record<string, Record<string, unknown>>>;
  /** Layout chain paths (root → deepest) resolved by the server. */
  readonly layouts?: readonly string[];
}

/**
 * Opaque query-rendering seam supplied by `@kwivajs/client`.
 *
 * `@kwivajs/ui` owns only the per-render lifecycle: create an isolated client,
 * let a discovery render start supported query hooks, flush them, dehydrate
 * the cache into the hydration seed, and hand the client/state to layouts.
 * The query engine itself never enters this package.
 */
/** Incoming request data handed to the per-render query client. */
export interface QueryRenderContext {
  /** Request headers, so server query calls keep auth/tenant scope. */
  readonly headers?: Record<string, string>;
}

export interface QueryRendering {
  /** Create one isolated query client for a single document render. */
  createClient(context?: QueryRenderContext): unknown;
  /**
   * Await in-flight queries without rejecting on individual query failures.
   * Resolves `true` when any fetch was awaited.
   */
  flush(client: unknown): Promise<boolean>;
  /** Produce serializable query-cache state for `HydrationSeed.query`. */
  dehydrate(client: unknown): unknown;
}

/** Seed embedded for hydration (`window.__KWIVA__`). */
export interface HydrationSeed extends PageSnapshot {
  /** Envelope/seed contract version. Legacy seeds omit it. */
  version?: 2;
  /** Per-route data keyed by route id (v2). */
  matches?: Readonly<Record<string, unknown>>;
  /** Dehydrated query state from `@kwivajs/client` (v2), opaque to the UI. */
  query?: unknown;
  props: unknown;
  /** Auth session (layouts + `usePage` read it without a round-trip). */
  session: Session | null;
  /** Current URL (ADR-0017 D4) — omitted by legacy seeds. */
  url?: string;
  /** Matched route pattern — omitted by legacy seeds. */
  component?: string;
  /** Resolved head, used to update document metadata on soft visits. */
  head?: Record<string, unknown>;
}

/** One matched route's data/error state in envelope v2. */
export interface RouteDataEntry {
  readonly id: string;
  readonly data?: unknown;
  readonly error?: { readonly name: string; readonly message: string };
  readonly boundary?: "error" | "notFound" | "pending";
}

/** Soft-navigation envelope v2: per-route data instead of one flat props bag. */
export interface RouteEnvelopeV2 extends PageSnapshot {
  readonly version: 2;
  readonly status: 200 | 302 | 400 | 404 | 500;
  readonly url: string;
  readonly routeId: string;
  readonly pattern: string;
  readonly params: Record<string, string>;
  readonly search: Record<string, unknown>;
  readonly head: Record<string, unknown>;
  readonly matches: readonly RouteDataEntry[];
  readonly session?: unknown;
  readonly redirect?: string;
}
