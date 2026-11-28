import { describe, expect, test } from "bun:test";

import { checkEnvRefs, readEnvRef } from "./env";

describe("env references", () => {
  test("accepts upper-snake env var names", () => {
    expect(() =>
      checkEnvRefs({ apiKey: "RESEND_API_KEY", url: "CACHE_URL" }, "mail.env")
    ).not.toThrow();
  });

  test("rejects literal secrets and malformed names", () => {
    expect(() => checkEnvRefs({ apiKey: "re_literal" }, "mail.env")).toThrow(
      /mail\.env\.apiKey/
    );
    expect(() => checkEnvRefs({ apiKey: "" }, "mail.env")).toThrow(
      /mail\.env\.apiKey/
    );
  });

  test("reads only the named variable", () => {
    const refs = { apiKey: "RESEND_API_KEY" } as const;
    expect(readEnvRef(refs, "apiKey", { RESEND_API_KEY: "secret" })).toBe(
      "secret"
    );
    expect(readEnvRef(refs, "apiKey", {})).toBeUndefined();
  });
});
