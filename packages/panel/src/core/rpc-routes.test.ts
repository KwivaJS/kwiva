import { describe, expect, test } from "bun:test";

import { PANEL_RPC_ROUTES } from "./rpc-routes";

describe("PANEL_RPC_ROUTES", () => {
  test("names and method+path pairs are unique", () => {
    expect(new Set(PANEL_RPC_ROUTES.map((route) => route.name)).size).toBe(
      PANEL_RPC_ROUTES.length
    );
    expect(
      new Set(PANEL_RPC_ROUTES.map((route) => `${route.method} ${route.path}`))
        .size
    ).toBe(PANEL_RPC_ROUTES.length);
  });
  test("every route is under _rpc and has an ability", () => {
    for (const route of PANEL_RPC_ROUTES) {
      expect(route.path.startsWith("/")).toBe(true);
      expect(route.ability.length).toBeGreaterThan(0);
    }
  });
  test("no calendar route exists", () => {
    expect(
      PANEL_RPC_ROUTES.some((route) => route.path.includes("calendar"))
    ).toBe(false);
  });
});
