import { afterEach, describe, expect, test } from "bun:test";

import {
  emailPassword,
  oauth,
  plugin,
  validateAuthConfig,
  type AuthConfig,
} from "../index";

function valid(): AuthConfig {
  return {
    appName: "app",
    env: { secret: "BETTER_AUTH_SECRET" },
    providers: [
      emailPassword({ minPasswordLength: 8 }),
      oauth("github", { scope: ["read:user"] }),
    ],
    plugins: [plugin("organization", { creatorRole: "owner" })],
    session: { expiresIn: 3600, cookie: { sameSite: "lax" } },
    rateLimit: { enabled: true, window: 10, max: 100 },
    trustedOrigins: ["http://localhost:3000"],
    advanced: { database: { generateId: "uuid", joins: true } },
    authorization: {
      provider: "admin",
      roles: { admin: { posts: ["read", "write"] } },
    },
  };
}

describe("validateAuthConfig", () => {
  test("accepts a fully configured section", () => {
    expect(() => validateAuthConfig(valid())).not.toThrow();
    expect(() => validateAuthConfig({})).not.toThrow();
  });

  test("rejects removed keys with a migration hint", () => {
    for (const section of [
      { driver: "better-auth" },
      { baseURL: "http://localhost" },
      { emailAndPassword: { enabled: true } },
      { socialProviders: { github: {} } },
    ]) {
      expect(() => validateAuthConfig(section)).toThrow(/removed/);
    }
  });

  test("rejects unknown keys (typos)", () => {
    expect(() => validateAuthConfig({ bogus: true })).toThrow(/bogus/);
    expect(() =>
      validateAuthConfig({ session: { expiresIn: 1, bogus: 2 } })
    ).toThrow(/session\.bogus/);
  });

  test("validates provider descriptors", () => {
    expect(() => validateAuthConfig({ providers: "x" })).toThrow(/providers/);
    expect(() => validateAuthConfig({ providers: [{ kind: "nope" }] })).toThrow(
      /kind/
    );
    expect(() =>
      validateAuthConfig({
        providers: [emailPassword(), emailPassword()],
      })
    ).toThrow(/unique provider kind/);
    expect(() =>
      validateAuthConfig({
        providers: [oauth("github"), oauth("github")],
      })
    ).toThrow(/unique OAuth provider/);
    expect(() =>
      validateAuthConfig({
        providers: [oauth("github"), oauth("google")],
      })
    ).not.toThrow();
    expect(() =>
      validateAuthConfig({
        providers: [oauth("github", { clientIdEnv: "literal" })],
      })
    ).toThrow(/UPPER_SNAKE/);
    expect(() =>
      validateAuthConfig({
        providers: [
          emailPassword({ minPasswordLength: 12, maxPasswordLength: 8 }),
        ],
      })
    ).toThrow(/maxPasswordLength/);
  });

  test("rejects login methods in the plugins list", () => {
    expect(() =>
      validateAuthConfig({ plugins: [{ kind: "passkey" }] })
    ).toThrow(/providers/);
    expect(() =>
      validateAuthConfig({ plugins: [{ kind: "admin" }, { kind: "admin" }] })
    ).toThrow(/unique plugin kind/);
    expect(() =>
      validateAuthConfig({ plugins: [{ kind: "admin", options: 1 }] })
    ).toThrow(/options/);
  });

  test("validates cookies and storage", () => {
    expect(() =>
      validateAuthConfig({
        session: { cookie: { sameSite: "none", secure: false } },
      })
    ).toThrow(/secure/);
    expect(() =>
      validateAuthConfig({ secondaryStorage: { kind: "redis" } })
    ).toThrow(/urlEnv/);
    expect(() =>
      validateAuthConfig({ secondaryStorage: { kind: "nope" } })
    ).toThrow(/kind/);
  });

  test("validates advanced, user and authorization shapes", () => {
    expect(() =>
      validateAuthConfig({
        advanced: { database: { generateId: "sqlite" } },
      })
    ).toThrow(/generateId/);
    expect(() => validateAuthConfig({ advanced: { unknown: true } })).toThrow(
      /advanced\.unknown/
    );
    expect(() =>
      validateAuthConfig({
        user: { additionalFields: { nickname: { type: "wat" } } },
      })
    ).toThrow(/type/);
    expect(() =>
      validateAuthConfig({ authorization: { provider: "nope" } })
    ).toThrow(/authorization\.provider/);
  });
});

describe("validateAuthConfig production rules", () => {
  const previousNodeEnv = process.env["NODE_ENV"];
  const previousSecret = process.env["BETTER_AUTH_SECRET"];

  afterEach(() => {
    if (previousNodeEnv === undefined) delete process.env["NODE_ENV"];
    else process.env["NODE_ENV"] = previousNodeEnv;
    if (previousSecret === undefined) delete process.env["BETTER_AUTH_SECRET"];
    else process.env["BETTER_AUTH_SECRET"] = previousSecret;
  });

  function production(): void {
    process.env["NODE_ENV"] = "production";
    delete process.env["BETTER_AUTH_SECRET"];
  }

  test("requires a secret", () => {
    production();
    expect(() => validateAuthConfig({})).toThrow(/BETTER_AUTH_SECRET/);
    expect(() =>
      validateAuthConfig({ env: { secret: "BETTER_AUTH_SECRET" } })
    ).not.toThrow();
  });

  test("rejects test utils", () => {
    production();
    expect(() =>
      validateAuthConfig({
        env: { secret: "BETTER_AUTH_SECRET" },
        test: { testUtils: true },
      })
    ).toThrow(/testUtils/);
  });

  test("rejects insecure cookies", () => {
    production();
    expect(() =>
      validateAuthConfig({
        env: { secret: "BETTER_AUTH_SECRET" },
        session: { cookie: { secure: false } },
      })
    ).toThrow(/secure/);
  });

  test("rejects short production passwords", () => {
    production();
    expect(() =>
      validateAuthConfig({
        env: { secret: "BETTER_AUTH_SECRET" },
        providers: [emailPassword({ minPasswordLength: 4 })],
      })
    ).toThrow(/minPasswordLength/);
  });
});
