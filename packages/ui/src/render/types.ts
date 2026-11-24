// Shared renderer types.

import type { Session } from "@kwiva/core";

/** Seed embedded for hydration (`window.__KWIVA__`). */
export interface HydrationSeed {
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
