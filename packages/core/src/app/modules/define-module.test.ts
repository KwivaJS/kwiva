import { describe, expect, test } from "bun:test";

import { defineModule, isModuleDefinition } from "./define-module";

describe("defineModule", () => {
  test("returns a shallow copy tagged kind: module", () => {
    const options = { prefix: "/blog", state: { a: 1 } };
    const module = defineModule(options);
    expect(module).toEqual({ kind: "module", ...options });
    expect(module).not.toBe(options);
  });

  test("isModuleDefinition recognises the factory output", () => {
    expect(isModuleDefinition(defineModule({}))).toBe(true);
    expect(isModuleDefinition({ kind: "page" })).toBe(false);
    expect(isModuleDefinition(null)).toBe(false);
  });
});
