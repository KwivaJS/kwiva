import { describe, expect, test } from "bun:test";

import { validateAuthConfig } from "./auth-config";

const base = () => ({
  providers: [],
  session: { secret: "local-dev-secret", maxAge: 3600 },
});

describe("auth adapter config", () => {
  test("accepts a named driver and env references", () => {
    expect(() =>
      validateAuthConfig({
        ...base(),
        driver: "better-auth",
        env: { secret: "BETTER_AUTH_SECRET" },
      })
    ).not.toThrow();
  });

  test("rejects unknown drivers and literal env values", () => {
    expect(() => validateAuthConfig({ ...base(), driver: "unknown" })).toThrow(
      /auth\.driver/
    );
    expect(() =>
      validateAuthConfig({ ...base(), env: { secret: "literal-secret" } })
    ).toThrow(/auth\.env\.secret/);
  });
});
