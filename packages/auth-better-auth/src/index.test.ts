import { describe, expect, test } from "bun:test";

import { createBetterAuthProvider } from "./definition";

describe("createBetterAuthProvider", () => {
  test("defaults the mount path and freezes the definition", () => {
    const definition = createBetterAuthProvider({ appName: "todo" });
    expect(definition.basePath).toBe("/api/auth");
    expect(Object.isFrozen(definition)).toBe(true);
    expect(Object.isFrozen(definition.options)).toBe(true);
  });

  test("keeps an explicit base path", () => {
    expect(createBetterAuthProvider({ basePath: "/auth" }).basePath).toBe(
      "/auth"
    );
  });
});
