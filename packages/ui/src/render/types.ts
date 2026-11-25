// Shared renderer types.

import type { Session } from "@kwiva/core";

/** Seed embedded for hydration (`window.__KWIVA__`). */
export interface HydrationSeed {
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
export interface RouteEnvelopeV2 {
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
