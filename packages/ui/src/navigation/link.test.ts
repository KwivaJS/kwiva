// compileHref — optional segments drop when absent, required stay literal.

import { describe, expect, test } from "bun:test";

import { compileHref } from "./link";

describe("compileHref", () => {
  test("root pattern keeps its slash", () => {
    expect(compileHref("/")).toBe("/");
    expect(compileHref("/", undefined, { q: "x" })).toBe("/?q=x");
  });

  test("optional params drop the segment when absent", () => {
    expect(compileHref("/posts/:id?")).toBe("/posts");
    expect(compileHref("/:lang?/about")).toBe("/about");
    expect(compileHref("/:lang?/about", { lang: "en" })).toBe("/en/about");
  });

  test("required params interpolate and encode", () => {
    expect(compileHref("/posts/:id", { id: "a b" })).toBe("/posts/a%20b");
    expect(compileHref("/posts/:id")).toBe("/posts/:id");
  });
});
