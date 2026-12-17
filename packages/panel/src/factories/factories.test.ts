import { describe, expect, test } from "bun:test";

import { definePanel, definePanelResource, definePanelView } from "./index";
import { PANEL_VIEW_KINDS, normalizeView } from "../views";

describe("panel factories", () => {
  test("tag every descriptor for discovery", () => {
    const resource = definePanelResource({ model: {}, label: "Posts" });
    expect(resource.kind).toBe("panel.resource");
    expect(
      (resource as unknown as Record<string, unknown>)["panel.descriptor"]
    ).toBe(true);
  });
  test("freeze descriptors", () => {
    const panel = definePanel({ label: "Ops" });
    expect(Object.isFrozen(panel)).toBe(true);
  });
  test("only five view kinds exist", () => {
    expect(PANEL_VIEW_KINDS).toHaveLength(5);
    expect(PANEL_VIEW_KINDS).not.toContain("calendar");
    expect(() => normalizeView({ kind: "calendar" as never })).toThrow();
    expect(definePanelView({ view: "board", label: "Board" }).kind).toBe(
      "panel.view"
    );
  });
});
