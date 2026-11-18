// Shared renderer types.

import type { Session } from "@kwiva/core";

/** Seed embedded for hydration (`window.__KWIVA__`). */
export interface HydrationSeed {
  props: unknown;
  /** Auth session (layouts + `usePage` read it without a round-trip). */
  session: Session | null;
}
