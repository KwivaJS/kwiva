// Shared renderer types.

import type { Session } from "@kwiva/core";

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
}

/** Seed embedded for hydration (`window.__KWIVA__`). */
export interface HydrationSeed extends PageSnapshot {
  /** Envelope/seed contract version. Legacy seeds omit it. */
  version?: 2;
  /** Per-route data keyed by route id (v2). */
  matches?: Readonly<Record<string, unknown>>;
  /** Dehydrated TanStack Query state (v2). */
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
