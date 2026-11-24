import { describe, expect, test } from "bun:test";

import { defineBetterAuth } from "./index";

describe("defineBetterAuth", () => {
  test("defaults the mount path and freezes the definition", () => {
    const definition = defineBetterAuth({ appName: "todo" });
    expect(definition.basePath).toBe("/api/auth");
    expect(Object.isFrozen(definition)).toBe(true);
    expect(Object.isFrozen(definition.options)).toBe(true);
  });

  test("keeps an explicit base path", () => {
    expect(defineBetterAuth({ basePath: "/auth" }).basePath).toBe("/auth");
  });
});
