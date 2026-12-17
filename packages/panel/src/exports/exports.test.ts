import { describe, expect, test } from "bun:test";

import { renderExport } from "./index";

describe("renderExport", () => {
  test("prefixes spreadsheet formulas", () => {
    const csv = renderExport([{ name: "=HYPERLINK(1)", safe: "+1" }], {
      resource: "x",
      columns: ["name", "safe"],
      format: "csv",
    });
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain("'+1");
  });
  test("drops unlisted columns", () => {
    const json = renderExport([{ name: "a", secret: "b" }], {
      resource: "x",
      columns: ["name"],
      format: "json",
    });
    expect(json).toBe('[{"name":"a"}]');
  });
});
