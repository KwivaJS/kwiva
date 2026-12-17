import { describe, expect, test } from "bun:test";

import { normalizeAuthConfig, resolveAuthDefaults } from "./defaults";
import { emailPassword, magicLink, oauth, plugin } from "./index";

describe("resolveAuthDefaults", () => {
  test("development defaults", () => {
    const defaults = resolveAuthDefaults({ production: false });
    expect(defaults.appName).toBe("Kwiva");
    expect(defaults.basePath).toBe("/api/auth");
    expect(defaults.session.expiresIn).toBe(7 * 24 * 60 * 60);
    expect(defaults.session.updateAge).toBe(24 * 60 * 60);
    expect(defaults.session.freshAge).toBe(24 * 60 * 60);
    expect(defaults.session.cookie).toEqual({
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: false,
    });
    expect(defaults.rateLimit).toEqual({
      enabled: false,
      window: 10,
      max: 100,
    });
    expect(defaults.advanced.useSecureCookies).toBe(false);
    expect(defaults.advanced.database?.joins).toBe(true);
    expect(defaults.emailPassword.minPasswordLength).toBe(8);
    expect(defaults.emailPassword.autoSignIn).toBe(true);
  });

  test("production defaults secure cookies and rate limits", () => {
    const defaults = resolveAuthDefaults({ production: true });
    expect(defaults.session.cookie?.secure).toBe(true);
    expect(defaults.rateLimit.enabled).toBe(true);
    expect(defaults.advanced.useSecureCookies).toBe(true);
  });
});

describe("normalizeAuthConfig", () => {
  test("applies defaults to an empty section", () => {
    const config = normalizeAuthConfig({}, { production: false });
    expect(config.appName).toBe("Kwiva");
    expect(config.basePath).toBe("/api/auth");
    expect(config.session.expiresIn).toBe(7 * 24 * 60 * 60);
    expect(config.rateLimit.window).toBe(10);
    expect(config.advanced.database?.joins).toBe(true);
    expect(config.emailAndPassword).toBeUndefined();
    expect(config.plugins).toBeUndefined();
  });

  test("emailPassword() owns password settings and merges defaults", () => {
    const config = normalizeAuthConfig(
      { providers: [emailPassword({ minPasswordLength: 12 })] },
      { production: false }
    );
    expect(config.emailAndPassword).toEqual({
      enabled: true,
      minPasswordLength: 12,
      autoSignIn: true,
      requireEmailVerification: false,
    });
  });

  test("oauth() defaults credentials to env refs and allows overrides", () => {
    const config = normalizeAuthConfig(
      {
        providers: [
          oauth("github", { scope: ["read:user"] }),
          oauth("gitlab", {
            clientIdEnv: "GITLAB_ID",
            clientSecretEnv: "GITLAB_SECRET",
          }),
        ],
      },
      { production: false }
    );
    expect(config.socialProviders?.["github"]).toEqual({
      scope: ["read:user"],
      clientIdEnv: "GITHUB_CLIENT_ID",
      clientSecretEnv: "GITHUB_CLIENT_SECRET",
    });
    expect(config.socialProviders?.["gitlab"]).toEqual({
      clientIdEnv: "GITLAB_ID",
      clientSecretEnv: "GITLAB_SECRET",
    });
  });

  test("plugin-backed providers are folded into plugin descriptors", () => {
    const config = normalizeAuthConfig(
      {
        providers: [magicLink({ expiresIn: 120 })],
        plugins: [plugin("organization", { creatorRole: "owner" })],
      },
      { production: false }
    );
    expect(config.plugins).toEqual([
      { kind: "organization", options: { creatorRole: "owner" } },
      { kind: "magicLink", options: { expiresIn: 120 } },
    ]);
  });

  test("explicit session and advanced values win over defaults", () => {
    const config = normalizeAuthConfig(
      {
        session: { expiresIn: 60, cookie: { secure: true } },
        advanced: { database: { generateId: "uuid" } },
      },
      { production: false }
    );
    expect(config.session.expiresIn).toBe(60);
    // Cookie defaults are preserved, the override wins.
    expect(config.session.cookie).toEqual({
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: true,
    });
    expect(config.advanced.database).toEqual({
      joins: true,
      generateId: "uuid",
    });
  });
});
