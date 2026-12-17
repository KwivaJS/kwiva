import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";

import type { PanelConfig } from "../config";
import type { PanelManifest } from "../manifest";
import { validatePanelConfig } from "../server/validate";
import { doctorPanel } from "./doctor";
import { installPanel } from "./install";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function tempRoot(): string {
  const root = mkdtempSync(join(import.meta.dir, "..", "..", ".tmp-doctor-"));
  roots.push(root);
  return root;
}

const config: PanelConfig = validatePanelConfig(undefined);

function manifest(overrides: Partial<PanelManifest> = {}): PanelManifest {
  return {
    schemaVersion: 1,
    mode: config.mode,
    panels: [{ key: "team.Ops", name: "Ops", label: "Ops", route: "/panel" }],
    models: [],
    resources: [
      { key: "team.Posts", name: "Posts", slug: "posts", label: "Posts" },
    ],
    relationManagers: [],
    pages: [],
    widgets: [],
    actions: [],
    fields: [],
    filters: [],
    lenses: [],
    metrics: [],
    notifications: [],
    tools: [],
    views: [],
    charts: [],
    stats: [],
    imports: [],
    exports: [],
    commands: [],
    dashboards: [],
    navigation: [],
    ...overrides,
  };
}

describe("doctorPanel", () => {
  test("a clean manifest with an installed layout is ok", async () => {
    const root = tempRoot();
    await installPanel(root, { routes: ["/panel"] });
    const report = await doctorPanel(root, manifest(), config);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.ok).toBe(true);
  });

  test("missing layouts are warnings, one per panel base", async () => {
    const root = tempRoot();
    const report = await doctorPanel(
      root,
      manifest({
        panels: [
          { key: "team.Ops", name: "Ops", label: "Ops", route: "/panel" },
          { key: "team.Admin", name: "Admin", label: "Admin", route: "/admin" },
        ],
      }),
      config
    );
    expect(report.ok).toBe(true);
    expect(
      report.warnings.filter((line) => line.includes("index.tsx")).length
    ).toBe(2);
  });

  test("duplicate bases, duplicate slugs and reserved slugs are errors", async () => {
    const root = tempRoot();
    const report = await doctorPanel(
      root,
      manifest({
        panels: [
          { key: "team.Ops", name: "Ops", label: "Ops", route: "/panel" },
          { key: "team.Admin", name: "Admin", label: "Admin", route: "/panel" },
        ],
        resources: [
          { key: "team.A", name: "A", slug: "posts" },
          { key: "team.B", name: "B", slug: "posts" },
          { key: "team.C", name: "C", slug: "settings" },
        ],
      }),
      config
    );
    expect(report.ok).toBe(false);
    expect(
      report.errors.some((line) =>
        line.startsWith("duplicate panel base path /panel")
      )
    ).toBe(true);
    expect(report.errors).toContain("duplicate resource slug posts");
    expect(report.errors).toContain(
      "resource slug settings is reserved by a Panel route"
    );
  });

  test("defaultPanel must name a discovered panel", async () => {
    const root = tempRoot();
    const report = await doctorPanel(root, manifest(), {
      ...config,
      defaultPanel: "Missing",
    });
    expect(report.errors).toContain(
      "defaultPanel Missing is not the panel mounted at /panel"
    );
  });

  test("no manifest is an error", async () => {
    const report = await doctorPanel(tempRoot(), undefined, config);
    expect(report.ok).toBe(false);
  });
});
