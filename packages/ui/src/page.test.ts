// definePage — factory forms, control flow, head resolution.
// layout-resolution — mirror segments, component identity, chain order,
// concrete-path matching, matchPath.

import { describe, expect, test } from "bun:test";
import { createElement } from "react";

import {
  definePage,
  notFound,
  PageNotFound,
  PageRedirect,
  redirect,
  resolveHead,
} from "./define-page";
import { layoutSegments, matchPath, resolveLayouts } from "./layout-resolution";

const render = (): null => null;

describe("definePage", () => {
  test("discovered form leaves path undefined", () => {
    const page = definePage({ render });
    expect(page.kind).toBe("page");
    expect(page.path).toBeUndefined();
    expect(page.load).toBeUndefined();
    expect(page.middleware).toEqual([]);
    expect(Object.isFrozen(page)).toBe(true);
  });

  test("additive form keeps the explicit path", () => {
    const page = definePage("/custom", {
      load: async () => ({ n: 1 }),
      render: ({ n }: { n: number }) => (n === 1 ? null : null),
    });
    expect(page.path).toBe("/custom");
  });

  test("requires render; paths must be absolute", () => {
    expect(() => definePage({} as never)).toThrow(TypeError);
    expect(() => definePage("relative", { render })).toThrow(TypeError);
    expect(() => definePage("", { render })).toThrow(TypeError);
    expect(() => definePage("/x", { render, middleware: {} as never })).toThrow(
      TypeError
    );
  });

  test("render output flows through", () => {
    const page = definePage({
      render: () => createElement("p", null, "hi"),
    });
    expect(page.render({})).not.toBeNull();
  });
});

describe("redirect / notFound", () => {
  test("redirect throws PageRedirect", () => {
    try {
      redirect("/login");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(PageRedirect);
      expect((error as PageRedirect).path).toBe("/login");
      expect((error as PageRedirect).status).toBe(302);
    }
  });

  test("notFound throws PageNotFound", () => {
    expect(() => notFound()).toThrow(PageNotFound);
  });

  test("resolveHead handles static and derived heads", () => {
    const page = definePage({ render, head: { title: "Hi" } });
    expect(resolveHead(page, {})).toEqual({ title: "Hi" });
    const derived = definePage({
      render,
      head: (props: { title: string }) => ({ title: props.title }),
    });
    expect(resolveHead(derived, { title: "Yo" })).toEqual({ title: "Yo" });
    expect(resolveHead(definePage({ render }), {})).toEqual({});
  });
});

const Root = (): null => null;
const Admin = (): null => null;
const Users = (): null => null;

describe("layoutSegments", () => {
  test("strips extensions and index aliases", () => {
    expect(layoutSegments("root.tsx")).toEqual([]);
    expect(layoutSegments("admin/users.tsx")).toEqual(["admin", "users"]);
    expect(layoutSegments("admin/index.tsx")).toEqual(["admin"]);
    expect(layoutSegments("root.ts")).toEqual([]);
  });
});

describe("resolveLayouts", () => {
  const layouts = [
    { path: "root.tsx", module: { default: Root } },
    { path: "admin.tsx", module: { default: Admin } },
    { path: "admin/users.tsx", module: { default: Users } },
  ];

  test("root wraps everything; deepest match wraps first (last)", () => {
    const chain = resolveLayouts("/admin/users/7", layouts);
    expect(chain.map((entry) => entry.segments)).toEqual([
      [],
      ["admin"],
      ["admin", "users"],
    ]);
    expect(chain[2]?.component).toBe(Users);
  });

  test("unrelated subtrees are excluded", () => {
    const chain = resolveLayouts("/posts/7", layouts);
    expect(chain.map((entry) => entry.segments)).toEqual([[]]);
  });

  test("literal layouts never wrap sibling params", () => {
    const withRecent = [
      ...layouts,
      { path: "posts/recent.tsx", module: { default: Users } },
    ];
    expect(resolveLayouts("/posts/7", withRecent).length).toBe(1);
    expect(resolveLayouts("/posts/recent", withRecent).length).toBe(2);
  });

  test("named exports work when no default exists", () => {
    const chain = resolveLayouts("/", [
      { path: "root.tsx", module: { RootLayout: Root } },
    ]);
    expect(chain[0]?.component).toBe(Root);
  });

  test("component-less modules throw descriptively", () => {
    expect(() =>
      resolveLayouts("/", [{ path: "root.tsx", module: {} }])
    ).toThrow(/no component/);
  });
});

describe("matchPath", () => {
  test("extracts params and rejects mismatches", () => {
    expect(matchPath("/posts/:id", "/posts/7")).toEqual({ id: "7" });
    expect(matchPath("/posts/:id", "/posts")).toBeNull();
    expect(matchPath("/posts/:id", "/posts/7/comments")).toBeNull();
    expect(matchPath("/", "/")).toEqual({});
    expect(matchPath("/posts", "/other")).toBeNull();
  });

  test("splats capture the rest", () => {
    expect(matchPath("/files/*", "/files/a/b")).toEqual({ "*": "a/b" });
  });

  test("params decode", () => {
    expect(matchPath("/q/:term", "/q/hello%20world")).toEqual({
      term: "hello world",
    });
  });
});
