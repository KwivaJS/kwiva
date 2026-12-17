import { describe, expect, test } from "bun:test";

import { cn } from "./cn";
import { initials } from "./format";

describe("cn", () => {
  test("merges conflicting tailwind classes", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
  });
  test("keeps unrelated classes", () => {
    expect(cn("flex", "items-center")).toBe("flex items-center");
  });
});

describe("initials", () => {
  test("takes the first two words", () => {
    expect(initials("Alex Morgan")).toBe("AM");
  });
});
