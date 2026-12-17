import { describe, expect, test } from "bun:test";

import type { PanelConfig } from "./config";
import { normalizePanelRoute, resolvePanelRoutes } from "./panel-routes";
import { validatePanelConfig } from "./server/validate";

const config: PanelConfig = validatePanelConfig(undefined);

describe("Panel route resolution", () => {
  test("paths are normalized", () => {
    expect(normalizePanelRoute("/panel/")).toBe("/panel");
    expect(normalizePanelRoute("admin")).toBe("/admin");
    expect(normalizePanelRoute("")).toBe("/");
  });

  test("no panels still yields the configured primary", () => {
    const resolved = resolvePanelRoutes([], config);
    expect(resolved.errors).toEqual([]);
    expect(resolved.primary.route).toBe("/panel");
  });

  test("one panel at the configured route is primary", () => {
    const resolved = resolvePanelRoutes(
      [{ key: "team.Ops", name: "Ops", label: "Operations", route: "/panel" }],
      config
    );
    expect(resolved.errors).toEqual([]);
    expect(resolved.primary.name).toBe("Ops");
    expect(resolved.routes[0]?.primary).toBe(true);
  });

  test("a panel without a route defaults to the configured route", () => {
    const resolved = resolvePanelRoutes(
      [{ key: "team.Ops", name: "Ops", label: "Operations" }],
      config
    );
    expect(resolved.errors).toEqual([]);
    expect(resolved.primary.route).toBe("/panel");
  });

  test("additional panels may declare their own base", () => {
    const resolved = resolvePanelRoutes(
      [
        { key: "team.Ops", name: "Ops", label: "Operations", route: "/panel" },
        { key: "team.Admin", name: "Admin", label: "Admin", route: "/admin" },
      ],
      config
    );
    expect(resolved.errors).toEqual([]);
    expect(resolved.routes.map((entry) => entry.route).sort()).toEqual([
      "/admin",
      "/panel",
    ]);
  });

  test("duplicate bases are rejected", () => {
    const resolved = resolvePanelRoutes(
      [
        { key: "team.Ops", name: "Ops", label: "Ops", route: "/panel" },
        { key: "team.Admin", name: "Admin", label: "Admin", route: "/panel" },
      ],
      config
    );
    expect(resolved.errors).toContain(
      "duplicate panel base path /panel (Ops, Admin)"
    );
  });

  test("nested bases are rejected", () => {
    const resolved = resolvePanelRoutes(
      [
        { key: "team.Ops", name: "Ops", label: "Ops", route: "/panel" },
        {
          key: "team.Admin",
          name: "Admin",
          label: "Admin",
          route: "/panel/admin",
        },
      ],
      config
    );
    expect(resolved.errors).toContain(
      "panel base /panel is a prefix of /panel/admin"
    );
  });

  test("a route elsewhere requires no primary panel", () => {
    const resolved = resolvePanelRoutes(
      [{ key: "team.Admin", name: "Admin", label: "Admin", route: "/admin" }],
      config
    );
    expect(resolved.errors).toContain(
      "no panel is mounted at panel.route /panel"
    );
    expect(resolved.primary.route).toBe("/panel");
  });

  test("defaultPanel must name the panel at the configured route", () => {
    const resolved = resolvePanelRoutes(
      [
        { key: "team.Ops", name: "Ops", label: "Ops", route: "/panel" },
        { key: "team.Admin", name: "Admin", label: "Admin", route: "/admin" },
      ],
      { ...config, defaultPanel: "Admin" }
    );
    expect(resolved.errors).toContain(
      "defaultPanel Admin is not the panel mounted at /panel"
    );
  });
});
