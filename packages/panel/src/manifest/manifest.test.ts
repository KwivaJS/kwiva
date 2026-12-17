import { describe, expect, test } from "bun:test";

import { DEFAULT_PANEL_CONFIG } from "../config";
import {
  definePanel,
  definePanelResource,
  definePanelWidget,
} from "../factories";
import { buildPanelManifest } from "./manifest";
import { PANEL_MANIFEST_VERSION } from "./manifest-types";

const units = [
  {
    name: "OperationsPanel",
    source: "src/app/panel/panels/operations-panel.ts",
    unit: definePanel({ label: "Operations", route: "/panel" }),
  },
  {
    name: "PostResource",
    source: "src/app/panel/resources/post-resource.ts",
    unit: definePanelResource({ model: {}, label: "Posts" }),
  },
  {
    name: "SalesWidget",
    source: "src/app/panel/widgets/sales-widget.ts",
    unit: definePanelWidget({
      label: "Sales",
      dashboard: "OperationsDashboard",
    }),
  },
];

describe("buildPanelManifest", () => {
  test("partitions tagged descriptors into buckets", () => {
    const manifest = buildPanelManifest(units, [], DEFAULT_PANEL_CONFIG);
    expect(manifest.schemaVersion).toBe(PANEL_MANIFEST_VERSION);
    expect(manifest.panels).toHaveLength(1);
    expect(manifest.resources).toHaveLength(1);
    expect(manifest.widgets).toHaveLength(1);
    expect(manifest.dashboards[0]?.key).toBe("OperationsDashboard");
  });
  test("is deterministic", () => {
    const first = buildPanelManifest(units, [], DEFAULT_PANEL_CONFIG);
    const second = buildPanelManifest(
      [...units].reverse(),
      [],
      DEFAULT_PANEL_CONFIG
    );
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });
  test("ignores untagged helper exports", () => {
    const manifest = buildPanelManifest(
      [
        ...units,
        { name: "helper", source: "x", unit: { label: "not a unit" } },
      ],
      [],
      DEFAULT_PANEL_CONFIG
    );
    expect(manifest.resources).toHaveLength(1);
  });
});
