// Auth config validation — good/bad section shapes + provider descriptors.

import { describe, expect, test } from "bun:test";

import {
  emailPassword,
  magicLink,
  oauth,
  validateAuthConfig,
  type AuthConfig,
} from "./config";

function goodConfig(): AuthConfig {
  return {
    providers: [emailPassword(), magicLink(), oauth("github")],
    session: { secret: "test-secret-32-chars-minimum-here!", maxAge: 3600 },
  };
}

describe("provider descriptors", () => {
  test("emailPassword/magicLink/oauth carry kind (+ provider name)", () => {
    expect(emailPassword()).toEqual({ kind: "emailPassword" });
    expect(magicLink()).toEqual({ kind: "magicLink" });
    expect(oauth("github")).toEqual({ kind: "oauth", provider: "github" });
  });

  test("descriptors carry per-provider hooks through", () => {
    const resolveUser = () => null;
    const descriptor = emailPassword({ resolveUser });
    expect(descriptor.resolveUser).toBe(resolveUser);
  });
});

describe("validateAuthConfig", () => {
  test("accepts a good section and narrows it", () => {
    const section: unknown = goodConfig();
    expect(() => validateAuthConfig(section)).not.toThrow();
  });

  test("accepts cookie overrides", () => {
    const section: unknown = {
      providers: [],
      session: {
        secret: "s".repeat(32),
        maxAge: 60,
        cookie: {
          name: "app_session",
          httpOnly: true,
          secure: true,
          sameSite: "strict",
          path: "/",
          domain: "example.com",
        },
      },
    };
    expect(() => validateAuthConfig(section)).not.toThrow();
  });

  test("rejects non-objects and missing sections", () => {
    for (const bad of [null, "auth", 42, []]) {
      expect(() => validateAuthConfig(bad)).toThrow(TypeError);
    }
    expect(() => validateAuthConfig({})).toThrow(TypeError);
    expect(() => validateAuthConfig({ providers: [] })).toThrow(TypeError);
  });

  test("rejects bad providers", () => {
    const base = goodConfig();
    expect(() =>
      validateAuthConfig({ ...base, providers: "emailPassword" })
    ).toThrow(TypeError);
    expect(() =>
      validateAuthConfig({ ...base, providers: [{ kind: "saml" }] })
    ).toThrow(TypeError);
    expect(() =>
      validateAuthConfig({ ...base, providers: [{ kind: "oauth" }] })
    ).toThrow(TypeError);
    expect(() =>
      validateAuthConfig({
        ...base,
        providers: [{ kind: "oauth", provider: "" }],
      })
    ).toThrow(TypeError);
    expect(() =>
      validateAuthConfig({
        ...base,
        providers: [{ kind: "emailPassword", verify: "yes" }],
      })
    ).toThrow(TypeError);
  });

  test("rejects bad session shapes", () => {
    const base = goodConfig();
    expect(() =>
      validateAuthConfig({
        ...base,
        session: { maxAge: 60 },
      })
    ).toThrow(TypeError);
    expect(() =>
      validateAuthConfig({
        ...base,
        session: { secret: "", maxAge: 60 },
      })
    ).toThrow(TypeError);
    for (const maxAge of [0, -5, Number.NaN, "3600"]) {
      expect(() =>
        validateAuthConfig({ ...base, session: { secret: "x", maxAge } })
      ).toThrow(TypeError);
    }
    expect(() =>
      validateAuthConfig({
        ...base,
        session: {
          secret: "x",
          maxAge: 60,
          cookie: { sameSite: "sometimes" },
        },
      })
    ).toThrow(TypeError);
  });

  test("accepts register/remember/rateLimit sections", () => {
    const section: unknown = {
      ...goodConfig(),
      register: { createUser: () => ({ id: "u1" }), minPasswordLength: 10 },
      remember: { maxAge: 999, cookie: { name: "remember_me" } },
      rateLimit: { login: { max: 3, windowMs: 30_000 } },
    };
    expect(() => validateAuthConfig(section)).not.toThrow();
  });

  test("rejects malformed register/remember/rateLimit sections", () => {
    const base = goodConfig();
    expect(() =>
      validateAuthConfig({ ...base, register: { minPasswordLength: 8 } })
    ).toThrow(TypeError);
    expect(() =>
      validateAuthConfig({
        ...base,
        register: { createUser: () => null, minPasswordLength: 0 },
      })
    ).toThrow(TypeError);
    expect(() =>
      validateAuthConfig({ ...base, remember: { maxAge: -1 } })
    ).toThrow(TypeError);
    expect(() =>
      validateAuthConfig({
        ...base,
        remember: { cookie: { sameSite: "sometimes" } },
      })
    ).toThrow(/remember\.cookie\.sameSite/);
    expect(() =>
      validateAuthConfig({
        ...base,
        rateLimit: { login: { max: 0, windowMs: 1_000 } },
      })
    ).toThrow(TypeError);
    expect(() =>
      validateAuthConfig({
        ...base,
        rateLimit: { login: { max: 5, windowMs: 0 } },
      })
    ).toThrow(TypeError);
  });

  test("accepts boolean/numeric trustProxy and rejects other shapes", () => {
    const base = goodConfig();
    for (const trustProxy of [false, true, 0, 2]) {
      expect(() => validateAuthConfig({ ...base, trustProxy })).not.toThrow();
    }
    for (const trustProxy of ["yes", -1, 1.5, null, []]) {
      expect(() => validateAuthConfig({ ...base, trustProxy })).toThrow(
        /trustProxy/
      );
    }
  });
});
