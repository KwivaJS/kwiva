// Policy registry — segment resolution, plural tolerance, discovery.

import { describe, expect, test } from "bun:test";

import { defineGate } from "./define-gate";
import { definePolicy } from "./define-policy";
import {
  getDefaultRegistry,
  policiesFromModules,
  policyFor,
  PolicyRegistry,
  registerPolicies,
  resetDefaultRegistry,
  segmentCandidates,
} from "./policy-registry";

const PostPolicy = definePolicy({
  view: () => true,
  manage: (user) => user.id === "ada",
});
const CategoryPolicy = definePolicy({ view: () => true });

describe("segmentCandidates", () => {
  test("covers exact, singular, and plural forms", () => {
    expect(segmentCandidates("posts")).toContain("posts");
    expect(segmentCandidates("posts")).toContain("post");
    expect(segmentCandidates("post")).toContain("posts");
    expect(segmentCandidates("categories")).toContain("category");
  });
});

describe("PolicyRegistry", () => {
  test("resolves plural-tolerantly", () => {
    const registry = new PolicyRegistry();
    registry.register({ posts: PostPolicy });
    expect(registry.resolve("posts")).toBe(PostPolicy);
    expect(registry.resolve("post")).toBe(PostPolicy);
    expect(registry.resolve("POSTS")).toBe(PostPolicy);
    expect(registry.resolve("nope")).toBeUndefined();
  });

  test("registerModules derives segments from export names", () => {
    const registry = new PolicyRegistry();
    registry.registerModules([{ PostPolicy, CategoryPolicy }]);
    expect(registry.resolve("post")).toBe(PostPolicy);
    expect(registry.resolve("categories")).toBe(CategoryPolicy);
  });
});

describe("policiesFromModules", () => {
  test("splits *Policy and *Gate exports; skips the rest", () => {
    const onlyEditors = defineGate(() => true);
    const { policies, gates } = policiesFromModules([
      { PostPolicy, onlyEditorsGate: onlyEditors, helper: 42 },
    ]);
    expect(policies["post"]).toBe(PostPolicy);
    expect(gates["onlyeditors"]).toBe(onlyEditors);
    expect(Object.keys(policies)).toEqual(["post"]);
  });
});

describe("default registry", () => {
  test("registerPolicies / policyFor / reset", () => {
    resetDefaultRegistry();
    try {
      registerPolicies({ posts: PostPolicy });
      expect(policyFor("post")).toBe(PostPolicy);
      expect(getDefaultRegistry().resolve("posts")).toBe(PostPolicy);
    } finally {
      resetDefaultRegistry();
    }
    expect(policyFor("posts")).toBeUndefined();
  });
});
