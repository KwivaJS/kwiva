import { describe, expect, test } from "bun:test";

import { DEFAULT_PANEL_CONFIG } from "../config";
import { validatePanelConfig } from "./validate";

describe("validatePanelConfig", () => {
  test("returns defaults for an absent section", () => {
    expect(validatePanelConfig(undefined)).toEqual(DEFAULT_PANEL_CONFIG);
  });

  test("output is frozen and defaults are never shared or mutated", () => {
    const first = validatePanelConfig(undefined);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.theme.presets)).toBe(true);
    validatePanelConfig({ theme: { density: "dense" }, route: "/admin" });
    expect(DEFAULT_PANEL_CONFIG.theme.density).toBe("comfortable");
    expect(DEFAULT_PANEL_CONFIG.route).toBe("/panel");
    expect(validatePanelConfig({ route: "/admin" }).route).toBe("/admin");
  });

  test("unknown keys are ignored for forward compatibility", () => {
    expect(() =>
      validatePanelConfig({ future: { thing: true } })
    ).not.toThrow();
  });

  test("rejects invalid base paths", () => {
    expect(() => validatePanelConfig({ route: "panel" })).toThrow();
    expect(() => validatePanelConfig({ route: "/panel/" })).toThrow(
      "panel.route"
    );
    expect(() => validatePanelConfig({ route: "/panel//x" })).toThrow(
      "panel.route"
    );
    expect(() => validatePanelConfig({ route: "/panel/$id" })).toThrow(
      "panel.route"
    );
  });

  test("rejects an invalid mode", () => {
    expect(() => validatePanelConfig({ mode: "nope" })).toThrow("panel.mode");
  });

  test("perPage must be one of the offered page sizes", () => {
    expect(() =>
      validatePanelConfig({
        resources: { perPage: 30, perPageOptions: [10, 25, 50] },
      })
    ).toThrow("panel.resources.perPageOptions");
    expect(() =>
      validatePanelConfig({ resources: { perPageOptions: [10, 10] } })
    ).toThrow("panel.resources.perPageOptions");
  });

  test("the default view must be enabled", () => {
    expect(() =>
      validatePanelConfig({ views: { default: "board", enabled: ["table"] } })
    ).toThrow("panel.views.enabled");
    expect(() => validatePanelConfig({ views: { enabled: [] } })).toThrow(
      "panel.views.enabled"
    );
  });

  test("theme presets are unique and include the accent", () => {
    expect(() =>
      validatePanelConfig({ theme: { presets: ["neutral", "neutral"] } })
    ).toThrow("panel.theme.presets");
    expect(() =>
      validatePanelConfig({ theme: { accent: "blue", presets: ["neutral"] } })
    ).toThrow("panel.theme.presets");
  });

  test("the navigation shortcut is one letter", () => {
    expect(() =>
      validatePanelConfig({ navigation: { shortcut: "ctrl+b" } })
    ).toThrow("panel.navigation.shortcut");
  });

  test("uploads cannot exceed the form upload cap", () => {
    expect(() =>
      validatePanelConfig({ forms: { maxUploadMb: 5 }, uploads: { maxMb: 10 } })
    ).toThrow("panel.uploads.maxMb");
  });

  test("retention windows and locales are validated", () => {
    expect(() => validatePanelConfig({ retention: { auditDays: -1 } })).toThrow(
      "panel.retention.auditDays"
    );
    expect(() =>
      validatePanelConfig({ i18n: { locale: "not a locale" } })
    ).toThrow("panel.i18n.locale");
  });

  test("a full section override validates and keeps its values", () => {
    const config = validatePanelConfig({
      route: "/admin",
      defaultPanel: "AdminPanel",
      theme: { accent: "violet", density: "compact" },
      layout: { shell: "floating", collapsible: "offcanvas", side: "right" },
      generated: {
        models: { include: ["Post"], exclude: ["Secret"], groupBy: "module" },
      },
      forms: { maxUploadMb: 50 },
      uploads: { maxMb: 25 },
      collaboration: { comments: false, sharing: { ttlDays: 1 } },
      retention: { auditDays: 30 },
      dashboard: { dateRange: "last7", refreshSeconds: 0 },
    });
    expect(config.route).toBe("/admin");
    expect(config.layout.side).toBe("right");
    expect(config.generated.models.include).toEqual(["Post"]);
    expect(config.uploads.maxMb).toBe(25);
    expect(config.collaboration.comments).toBe(false);
    expect(config.collaboration.shares).toBe(true);
    expect(config.retention.auditDays).toBe(30);
    expect(config.dashboard.refreshSeconds).toBe(0);
  });
});
