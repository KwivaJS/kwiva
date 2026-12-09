import { describe, expect, test } from "bun:test";

import {
  ClientRequestError,
  buildRouteUrl,
  substitutePath,
} from "./route-codec";

describe("substitutePath", () => {
  test("encodes path params so they cannot change the request target", () => {
    expect(substitutePath("/posts/:id", { id: "a/b?c#d" }, "r")).toEqual([
      "posts",
      encodeURIComponent("a/b?c#d"),
    ]);
  });

  test("expands a splat while keeping its path structure", () => {
    expect(substitutePath("/files/*", { "*": "a/b c" }, "r")).toEqual([
      "files",
      "a",
      "b%20c",
    ]);
    expect(substitutePath("/files/*rest", { rest: "x/y" }, "r")).toEqual([
      "files",
      "x",
      "y",
    ]);
  });

  test("rejects a splat that is not the last segment", () => {
    expect(() => substitutePath("/*/tail", { "*": "x" }, "r")).toThrow(
      /last segment/
    );
  });

  test("rejects params the template never references", () => {
    expect(() =>
      substitutePath("/posts/:id", { id: "1", extra: "x" }, "r")
    ).toThrow(/unknown path param "extra"/);
  });

  test("rejects a missing param with a client error", () => {
    try {
      substitutePath("/posts/:id", {}, "r");
      throw new Error("expected a throw");
    } catch (error) {
      expect(error).toBeInstanceOf(ClientRequestError);
      expect((error as ClientRequestError).message).toContain(
        'missing path param "id"'
      );
    }
  });
});

describe("buildRouteUrl", () => {
  test("does not double-encode substituted params", () => {
    expect(
      buildRouteUrl("http://x/", "/posts/:id", { id: "a/b" }, "r", {
        q: "1 2",
      })
    ).toBe(`http://x/posts/${encodeURIComponent("a/b")}?q=1+2`);
  });
});
