import { describe, expect, test } from "bun:test";
import { resetRegistry } from "@kwivajs/data";
import { resolve } from "node:path";

import { panelInternalUnits } from "./internal-units";
import { validatePanelConfig } from "../server/validate";

// The model registry is process-global; other test files in this package
// register the same model names, so start each file from a clean registry.
resetRegistry();

const config = validatePanelConfig(undefined);

const root = resolve(import.meta.dir, "..", "..");

describe("panelInternalUnits", () => {
  test("importing @kwivajs/panel/server registers no panel models", () => {
    const script = `
      import { boundOf, registeredModels } from "@kwivajs/data";
      await import("@kwivajs/panel/server");
      const names = registeredModels()
        .map((model) => boundOf(model)?.name ?? "")
        .filter((name) => name.startsWith("panel_"));
      console.log(JSON.stringify(names));
    `;
    const result = Bun.spawnSync(["bun", "-e", script], { cwd: root });
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(new TextDecoder().decode(result.stdout))).toEqual([]);
  });

  test("units are created on first call and cached", () => {
    const first = panelInternalUnits(config);
    const second = panelInternalUnits(config);
    expect(first.models.length).toBeGreaterThan(10);
    expect(first.models[0]).toBe(second.models[0]);
    expect(first.jobs[0]).toBe(second.jobs[0]);
  });

  test("import/export and collaboration models follow their flags", () => {
    const without = panelInternalUnits({
      ...config,
      resources: { ...config.resources, import: false, export: false },
      collaboration: {
        ...config.collaboration,
        comments: false,
        attachments: false,
        subscriptions: false,
        shares: false,
      },
    });
    const all = panelInternalUnits(config);
    expect(all.models.length).toBe(without.models.length + 6);
  });
});
