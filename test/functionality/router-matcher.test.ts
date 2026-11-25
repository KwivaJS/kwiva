// Router matcher gate — ranked precedence shared by server and client.

import { describe, expect, test } from "bun:test";

import { buildTree, matchRoute } from "../../packages/ui/src/routing";
import { resolvePage } from "../../packages/ui/src/navigation/navigation";

const fakePage = {
  kind: "page" as const,
  path: undefined,
  render: () => null,
  head: undefined,
  load: undefined,
  middleware: [],
};

const descriptors = [
  {
    id: "posts/new",
    kind: "page" as const,
    path: "/posts/new",
    mode: "exact" as const,
    source: "posts/new.tsx",
  },
  {
    id: "posts/$id",
    kind: "page" as const,
    path: "/posts/:id",
    mode: "exact" as const,
    source: "posts/$id.tsx",
  },
  {
    id: "files/$",
    kind: "page" as const,
    path: "/files/*",
    mode: "exact" as const,
    source: "files/$.tsx",
  },
];

const tree = buildTree(descriptors);

describe("router matcher gate", () => {
  test("static sibling wins over dynamic parameter", () => {
    expect(matchRoute(tree, "/posts/new")?.pattern).toBe("/posts/new");
    expect(
      resolvePage("/posts/new", [
        { pattern: "/posts/:id", page: fakePage },
        { pattern: "/posts/new", page: fakePage },
      ]).pattern
    ).toBe("/posts/new");
  });

  test("splat and malformed encoding are handled without throwing", () => {
    expect(matchRoute(tree, "/files/a/b/c")?.params["*"]).toBe("a/b/c");
    expect(matchRoute(tree, "/posts/%ZZ")).toBeNull();
  });
});
