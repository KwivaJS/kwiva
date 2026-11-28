// PageSnapshot is the internal common denominator: adding it must not make any
// legacy seed / envelope / page-state shape require new fields or change old
// ones. These assertions compile as part of the typecheck gate.

import { describe, expect, test } from "bun:test";

import type { PageEnvelope } from "../navigation/envelope";
import type { PageState } from "../navigation/navigation";
import type { HydrationSeed, PageSnapshot, RouteEnvelopeV2 } from "./types";

describe("PageSnapshot compatibility", () => {
  test("legacy and v2 shapes all satisfy the shared contract", () => {
    const legacySeed: HydrationSeed = { props: { n: 1 }, session: null };
    const v2Seed: HydrationSeed = {
      version: 2,
      url: "/posts",
      component: "/posts/:id",
      matches: { "posts/:id": { id: "7" } },
      query: undefined,
      props: { id: "7" },
      session: null,
      head: { title: "Post" },
    };
    const envelope: PageEnvelope = {
      component: "/posts",
      url: "/posts",
      props: {},
    };
    const v2Envelope: RouteEnvelopeV2 = {
      version: 2,
      status: 200,
      url: "/posts/7",
      routeId: "posts/:id",
      pattern: "/posts/:id",
      params: { id: "7" },
      search: {},
      head: {},
      matches: [],
    };
    const state: PageState = {
      url: "/posts",
      component: "/posts",
      props: {},
      session: null,
    };

    const snapshots: PageSnapshot[] = [
      legacySeed,
      v2Seed,
      envelope,
      v2Envelope,
      state,
    ];
    expect(snapshots).toHaveLength(5);
    expect(legacySeed).toEqual({ props: { n: 1 }, session: null });
    expect(v2Seed.version).toBe(2);
    expect(v2Envelope.routeId).toBe("posts/:id");
    expect(state.session).toBeNull();
  });

  test("shared fields keep one meaning across all shapes", () => {
    const shared: PageSnapshot = {
      url: "/posts/7?q=1",
      head: { title: "Post" },
      session: null,
      routeId: "posts/:id",
      pattern: "/posts/:id",
      params: { id: "7" },
      search: { q: "1" },
    };
    const seed: HydrationSeed = { ...shared, props: {}, session: null };
    const envelope: PageEnvelope = {
      component: shared.pattern ?? "/",
      url: shared.url ?? "/",
      props: {},
      ...shared,
    };
    expect(seed.head).toEqual({ title: "Post" });
    expect(envelope.params).toEqual({ id: "7" });
    expect(envelope.search).toEqual({ q: "1" });
    expect(seed.routeId).toBe("posts/:id");
  });
});
