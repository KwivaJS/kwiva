import { describe, expect, test } from "bun:test";

import { joinRoutePath } from "./route-path";

describe("joinRoutePath", () => {
  const cases: Array<[string, string, string]> = [
    ["", "/posts", "/posts"],
    ["/blog", "/posts", "/blog/posts"],
    ["/blog/", "/posts", "/blog/posts"],
    ["/blog", "posts", "/blog/posts"],
    ["/", "/posts", "/posts"],
    ["/blog", "/", "/blog"],
    ["/", "/", "/"],
    ["", "/", "/"],
    ["/blog", "/posts/:id", "/blog/posts/:id"],
    ["/blog", "/files/*", "/blog/files/*"],
    ["/api/v1", "/users", "/api/v1/users"],
  ];
  for (const [prefix, path, expected] of cases) {
    test(`${JSON.stringify(prefix)} + ${JSON.stringify(path)} → ${expected}`, () => {
      expect(joinRoutePath(prefix, path)).toBe(expected);
    });
  }
});
