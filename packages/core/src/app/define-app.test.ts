import { describe, expect, test } from "bun:test";

import { defineApp, derivePageRoute } from "../index";

describe("defineApp", () => {
  test("returns an AppDefinition record (not a server)", () => {
    const app = defineApp({ name: "kwiva-app" });
    expect(app.name).toBe("kwiva-app");
    expect(app).toEqual({ name: "kwiva-app" });
  });

  test("carries additive arrays through", () => {
    const app = defineApp({ name: "app", pages: [{ path: "/out-of-tree" }] });
    expect(app.pages).toEqual([{ path: "/out-of-tree" }]);
  });
});

describe("derivePageRoute (ADR-0014)", () => {
  const cases: Array<[string, string]> = [
    ["index.tsx", "/"],
    ["posts/index.tsx", "/posts"],
    ["posts/show.tsx", "/posts/show"],
    ["posts/$id.tsx", "/posts/:id"],
    ["files/$.tsx", "/files/*"],
    ["admin/$.tsx", "/admin/*"],
    ["posts/$id/comments.tsx", "/posts/:id/comments"],
    ["posts/index.ts", "/posts"],
    ["settings/profile.tsx", "/settings/profile"],
  ];
  for (const [file, route] of cases) {
    test(`${file} → ${route}`, () => {
      expect(derivePageRoute(file)).toBe(route);
    });
  }

  test("a lone index maps to the root", () => {
    expect(derivePageRoute("index.tsx")).toBe("/");
  });
});
