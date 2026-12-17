import { describe, expect, test } from "bun:test";

import { buildTree, compileRoute, matchPattern, matchRoute } from "./index";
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

  test("optional segments match zero or one segment, anywhere", () => {
    expect(matchPattern("/posts/:id?", "/posts")).toEqual({});
    expect(matchPattern("/posts/:id?", "/posts/7")).toEqual({ id: "7" });
    expect(matchPattern("/:lang?/about", "/about")).toEqual({});
    expect(matchPattern("/:lang?/about", "/en/about")).toEqual({ lang: "en" });
    expect(matchPattern("/:lang?/about", "/en/team/about")).toBeNull();
    expect(matchPattern("/posts/:id?", "/posts/7/comments")).toBeNull();
  });

  test("optional routes rank below dynamic and above splat", () => {
    const tree = buildTree([
      ...descriptors,
      {
        id: "posts/$id?",
        kind: "page",
        path: "/posts/:id?",
        mode: "exact",
        source: "posts/$id?.tsx",
      },
    ]);
    const dynamicRank = compileRoute("/a/:id").rank;
    const optionalRank = compileRoute("/a/:id?").rank;
    const splatRank = compileRoute("/a/*").rank;
    expect(optionalRank[1]!).toBeLessThan(dynamicRank[1]!);
    expect(optionalRank[1]!).toBeGreaterThan(splatRank[1]!);
    expect(matchRoute(tree, "/posts")?.pattern).toBe("/posts/:id?");
    expect(matchRoute(tree, "/posts/7")?.pattern).toBe("/posts/:id");
  });

  test("nameless dynamic segments are rejected at compile time", () => {
    expect(() => compileRoute("/posts/:")).toThrow(/no parameter name/);
    expect(() => compileRoute("/posts/:?")).toThrow(/no parameter name/);
  });

  test("omitted parents auto-attach to the nearest covering layout", () => {
    const nested = buildTree([
      ...descriptors,
      {
        id: "layouts/admin",
        kind: "layout",
        path: "/admin",
        mode: "prefix",
        source: "layouts/admin.tsx",
      },
      {
        id: "layouts/admin/users",
        kind: "layout",
        path: "/admin/users",
        mode: "prefix",
        source: "layouts/admin/users.tsx",
      },
      {
        id: "admin/users/$id",
        kind: "page",
        path: "/admin/users/:id",
        mode: "exact",
        source: "admin/users/$id.tsx",
      },
      {
        id: "admin/other",
        kind: "page",
        path: "/admin/other",
        mode: "exact",
        source: "admin/other.tsx",
      },
    ]);
    const byId = new Map(nested.nodes.map((node) => [node.id, node]));
    expect(byId.get("admin/users/$id")?.parentId).toBe("layouts/admin/users");
    expect(byId.get("admin/other")?.parentId).toBe("layouts/admin");
    expect(byId.get("layouts/admin/users")?.parentId).toBe("layouts/admin");
    expect(
      matchRoute(nested, "/admin/users/7")?.matches.map((m) => m.node.id)
    ).toEqual([
      "layouts/root",
      "layouts/admin",
      "layouts/admin/users",
      "admin/users/$id",
    ]);
    expect(
      matchRoute(nested, "/admin/other")?.matches.map((m) => m.node.id)
    ).toEqual(["layouts/root", "layouts/admin", "admin/other"]);
  });

  test("explicit parentId null keeps the prefix layout fallback", () => {
    const flat = buildTree([
      {
        id: "layouts/root",
        kind: "layout",
        path: "/",
        mode: "prefix",
        parentId: null,
        source: "layouts/root.tsx",
      },
      {
        id: "home",
        kind: "page",
        path: "/home",
        mode: "exact",
        parentId: null,
        source: "home.tsx",
      },
    ]);
    expect(matchRoute(flat, "/home")?.matches.map((m) => m.node.id)).toEqual([
      "layouts/root",
      "home",
    ]);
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

  test("parametric siblings with the same shape are rejected", () => {
    expect(() =>
      buildTree([
        {
          id: "posts/$id",
          kind: "page",
          path: "/posts/:id",
          mode: "exact",
          source: "posts/$id.tsx",
        },
        {
          id: "posts/$slug",
          kind: "page",
          path: "/posts/:slug",
          mode: "exact",
          source: "posts/$slug.tsx",
        },
      ])
    ).toThrow(/duplicate route/);
  });

  test("different shapes under the same prefix stay valid", () => {
    expect(() =>
      buildTree([
        {
          id: "posts/$id",
          kind: "page",
          path: "/posts/:id",
          mode: "exact",
          source: "posts/$id.tsx",
        },
        {
          id: "posts/new",
          kind: "page",
          path: "/posts/new",
          mode: "exact",
          source: "posts/new.tsx",
        },
      ])
    ).not.toThrow();
  });

  test("the compiled index agrees with the linear oracle", () => {
    const { index: _ignored, ...oracle } = tree;
    expect(tree.index).toBeDefined();
    const paths = [
      "/",
      "/posts",
      "/posts/",
      "/posts/7",
      "/posts/new",
      "/posts/7/comments",
      "/files/a/b%20c",
      "/files",
      "/nope",
      "/posts/%ZZ",
    ];
    for (const path of paths) {
      const fast = matchRoute(tree, path);
      const slow = matchRoute(oracle, path);
      expect(fast?.pattern).toBe(slow?.pattern);
      expect(fast?.params ?? {}).toEqual(slow?.params ?? {});
      expect(fast?.matches.map((entry) => entry.node.id) ?? []).toEqual(
        slow?.matches.map((entry) => entry.node.id) ?? []
      );
    }
  });
});
