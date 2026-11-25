import { describe, expect, test } from "bun:test";

import { buildTree, compileRoute, matchRoute } from "./index";
import type { RouteDescriptor } from "./tree";

const descriptors: RouteDescriptor[] = [
  {
    id: "layouts/root",
    kind: "layout",
    path: "/",
    mode: "prefix",
    source: "layouts/root.tsx",
  },
  {
    id: "posts/index",
    kind: "page",
    path: "/posts",
    mode: "exact",
    source: "posts/index.tsx",
  },
  {
    id: "posts/new",
    kind: "page",
    path: "/posts/new",
    mode: "exact",
    source: "posts/new.tsx",
  },
  {
    id: "posts/$id",
    kind: "page",
    path: "/posts/:id",
    mode: "exact",
    source: "posts/$id.tsx",
  },
  {
    id: "files/$",
    kind: "page",
    path: "/files/*",
    mode: "exact",
    source: "files/$.tsx",
  },
  {
    id: "not-found",
    kind: "notFound",
    path: "/404",
    mode: "exact",
    source: "generated",
  },
];

const tree = buildTree(descriptors);

describe("routing matcher", () => {
  test("static siblings beat dynamic parameters", () => {
    const result = matchRoute(tree, "/posts/new");
    expect(result?.pattern).toBe("/posts/new");
    expect(result?.params).toEqual({});
  });

  test("dynamic parameters match their own path", () => {
    const result = matchRoute(tree, "/posts/7");
    expect(result?.pattern).toBe("/posts/:id");
    expect(result?.params.id).toBe("7");
  });

  test("splat captures the decoded tail", () => {
    const result = matchRoute(tree, "/files/a/b%20c");
    expect(result?.pattern).toBe("/files/*");
    expect(result?.params["*"]).toBe("a/b c");
  });

  test("trailing slashes and duplicate slashes normalize", () => {
    expect(matchRoute(tree, "/posts/7/")?.pattern).toBe("/posts/:id");
    expect(matchRoute(tree, "//posts//7")?.pattern).toBe("/posts/:id");
  });

  test("layouts compose root-first", () => {
    const result = matchRoute(tree, "/posts/7");
    expect(result?.matches.map((match) => match.node.id)).toEqual([
      "layouts/root",
      "posts/$id",
    ]);
  });

  test("malformed encoding does not match or throw", () => {
    expect(matchRoute(tree, "/posts/%ZZ")).toBeNull();
  });

  test("rank vectors compare static above dynamic above splat", () => {
    const staticRank = compileRoute("/a/b").rank;
    const dynamicRank = compileRoute("/a/:id").rank;
    const splatRank = compileRoute("/a/*").rank;
    expect(staticRank[1]).toBeGreaterThan(dynamicRank[1]!);
    expect(dynamicRank[1]!).toBeGreaterThan(splatRank[1]!);
  });

  test("duplicate descriptors are rejected", () => {
    expect(() =>
      buildTree([
        ...descriptors,
        {
          id: "posts/new-2",
          kind: "page",
          path: "/posts/new",
          mode: "exact",
          source: "duplicate",
        },
      ])
    ).toThrow(/duplicate route/);
  });
});
