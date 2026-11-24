import { parse } from "devalue";
import { describe, expect, test } from "bun:test";

import { defineIsland, renderIsland } from "./define-island";

describe("island props", () => {
  test("serializes rich values without emitting raw '<'", () => {
    const island = defineIsland(() => null, { name: "counter" });
    const when = new Date("2026-01-01T00:00:00.000Z");
    const element = renderIsland(island, {
      when,
      missing: undefined,
      html: "</script><img src=x>",
    });
    const raw = (element.props as Record<string, unknown>)[
      "data-kwiva-props"
    ] as string;
    expect(raw).not.toContain("<");
    expect(parse(raw)).toEqual({
      when,
      missing: undefined,
      html: "</script><img src=x>",
    });
  });
});
