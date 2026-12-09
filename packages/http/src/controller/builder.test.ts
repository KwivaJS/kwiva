import { describe, expect, test } from "bun:test";

import { defineController } from "./define-controller";

function firstPath(prefix: string, path: string): string {
  const controller = defineController({
    prefix,
    routes: (api) => {
      api.get(path, () => "ok");
    },
  });
  return controller.routes[0]?.fullPath ?? "";
}

describe("controller path composition", () => {
  test("a '/' prefix does not produce a double slash", () => {
    expect(firstPath("/", "/posts")).toBe("/posts");
  });

  test("a '/' prefix with the root path stays '/'", () => {
    expect(firstPath("/", "/")).toBe("/");
  });

  test("an empty prefix and a bare path normalize to one slash", () => {
    expect(firstPath("", "posts")).toBe("/posts");
  });
});
