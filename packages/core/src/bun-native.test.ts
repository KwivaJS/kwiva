import { describe, expect, test } from "bun:test";

import {
  bunDirname,
  bunFileUrl,
  bunIsAbsolute,
  bunJoinPath,
  bunNormalizePath,
  bunRelativePath,
  bunResolvePath,
} from "./bun-native";

describe("bun-native path helpers", () => {
  test("normalizes separators without case folding", () => {
    expect(bunNormalizePath("a\\b//C")).toBe("a/b/C");
  });

  test("detects POSIX and Windows roots", () => {
    expect(bunIsAbsolute("/x")).toBe(true);
    expect(bunIsAbsolute("C:/x")).toBe(true);
    expect(bunIsAbsolute("a/b")).toBe(false);
  });

  test("resolves dot segments", () => {
    expect(bunJoinPath("a", "b", "../c")).toBe("a/c");
    expect(bunResolvePath("/a/../b")).toBe("/b");
  });

  test("computes relative paths", () => {
    expect(bunRelativePath("a/b", "a/c/d")).toBe("../c/d");
  });

  test("computes dirname", () => {
    expect(bunDirname("a/b/c.ts")).toBe("a/b");
  });

  test("builds file URLs", () => {
    expect(bunFileUrl("C:/Users/x/a.ts")).toBe("file:///C:/Users/x/a.ts");
  });
});
