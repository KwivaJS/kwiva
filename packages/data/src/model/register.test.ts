// Registration freezes the compiled IR: it is a contract, not runtime state.
// Hooks/observers remain runtime-registerable afterwards.

import { afterEach, describe, expect, test } from "bun:test";

import { defineModel } from "./define-model";
import { bindModelName, resetRegistry } from "./register";

afterEach(resetRegistry);

describe("model IR immutability", () => {
  test("is frozen once the model is registered", () => {
    const Post = defineModel((f) => ({ id: f.id(), title: f.string() }));
    expect(Object.isFrozen(Post.ir)).toBe(false);

    bindModelName("FrozenPost", Post);

    expect(Object.isFrozen(Post.ir)).toBe(true);
    expect(Object.isFrozen(Post.ir.fields)).toBe(true);
    expect(Object.isFrozen(Post.ir.options)).toBe(true);
    expect(
      () => ((Post.ir.fields as Record<string, unknown>)["x"] = {})
    ).toThrow();
    expect(() => Post.index(["title"])).toThrow("immutable");
    expect(() => Post.unique(["title"])).toThrow("immutable");
  });

  test("hooks and observers stay runtime-registerable after freeze", () => {
    const Post = defineModel((f) => ({ id: f.id() }));
    bindModelName("HookPost", Post);

    expect(() => Post.hook("afterSave", () => undefined)).not.toThrow();
    expect(() => Post.observe({ afterSave: () => undefined })).not.toThrow();
  });
});
