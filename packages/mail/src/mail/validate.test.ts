import { describe, expect, test } from "bun:test";

import { validateMailConfig } from "./validate";

describe("mail adapter config", () => {
  test("accepts a named transport and env references", () => {
    expect(
      validateMailConfig({
        transport: "resend",
        from: "reports@example.com",
        env: { apiKey: "RESEND_API_KEY" },
      })
    ).toEqual({
      transport: "resend",
      from: "reports@example.com",
      env: { apiKey: "RESEND_API_KEY" },
    });
  });

  test("rejects literal credentials in env references", () => {
    expect(() =>
      validateMailConfig({ transport: "resend", env: { apiKey: "re_literal" } })
    ).toThrow(/mail\.env\.apiKey/);
  });
});
