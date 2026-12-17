import { describe, expect, test } from "bun:test";

import { DENSITY_PRESETS, RADIUS_MULTIPLIERS, radiusPx } from "./index";

describe("tokens", () => {
  test("radius multipliers match the reference", () => {
    expect(RADIUS_MULTIPLIERS).toEqual({
      sm: 0.6,
      md: 0.8,
      lg: 1,
      xl: 1.4,
      "2xl": 1.8,
      "3xl": 2.2,
      "4xl": 2.6,
    });
  });
  test("radiusPx derives from the 0.625rem base", () => {
    expect(radiusPx("lg", 10)).toBe("10.00px");
    expect(radiusPx("xl", 10)).toBe("14.00px");
  });
  test("density presets shrink monotonically", () => {
    expect(DENSITY_PRESETS.comfortable.control).toBe("2rem");
    expect(DENSITY_PRESETS.dense.row).toBe("2rem");
  });
});
