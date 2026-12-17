import { describe, expect, test } from "bun:test";

import {
  emailOtp,
  emailPassword,
  magicLink,
  normalizeProviders,
  oauth,
  passkey,
  providerEnvName,
} from "./index";

describe("provider factories", () => {
  test("each factory returns a frozen descriptor with default options", () => {
    const descriptor = emailPassword();
    expect(descriptor.kind).toBe("emailPassword");
    expect(descriptor.options).toEqual({});
    expect(Object.isFrozen(descriptor)).toBe(true);
    expect(magicLink().kind).toBe("magicLink");
    expect(passkey().kind).toBe("passkey");
    expect(emailOtp().kind).toBe("emailOtp");
  });

  test("options are carried verbatim", () => {
    const options = { minPasswordLength: 10, autoSignIn: false };
    expect(emailPassword(options).options).toBe(options);
  });

  test("oauth keeps the provider name", () => {
    const descriptor = oauth("github", { scope: ["repo"] });
    expect(descriptor.kind).toBe("oauth");
    expect(descriptor.provider).toBe("github");
    expect(descriptor.options).toEqual({ scope: ["repo"] });
  });
});

describe("normalizeProviders", () => {
  test("derives engine fields from every provider family", () => {
    const normalized = normalizeProviders([
      emailPassword({ requireEmailVerification: true }),
      oauth("github"),
      magicLink(),
    ]);
    expect(normalized.emailAndPassword?.enabled).toBe(true);
    expect(normalized.emailAndPassword?.requireEmailVerification).toBe(true);
    expect(normalized.socialProviders["github"]).toEqual({
      clientIdEnv: "GITHUB_CLIENT_ID",
      clientSecretEnv: "GITHUB_CLIENT_SECRET",
    });
    expect(normalized.plugins).toEqual([{ kind: "magicLink" }]);
  });

  test("providerEnvName upper-snakes the provider name", () => {
    expect(providerEnvName("github", "CLIENT_ID")).toBe("GITHUB_CLIENT_ID");
    expect(providerEnvName("my-provider", "CLIENT_ID")).toBe(
      "MY_PROVIDER_CLIENT_ID"
    );
  });
});
