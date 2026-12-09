// Auth config validation. Hand-written: valibot stays sealed to core/http.
//
// `validateAuthConfig` is wired into `loadConfig` as the section validator for
// `src/config/auth.ts`. It rejects unsafe production settings (missing secret,
// test utils, insecure cookies) instead of silently falling back.

import { checkEnvRefs, isRecord } from "@kwiva/core";

import type { AuthConfig, AuthPluginKind } from "./auth-config";

const PLUGIN_KINDS: ReadonlySet<string> = new Set<AuthPluginKind>([
  "twoFactor",
  "magicLink",
  "emailOTP",
  "passkey",
  "username",
  "anonymous",
  "phoneNumber",
  "genericOAuth",
  "oneTap",
  "siwe",
  "oneTimeToken",
  "admin",
  "organization",
  "scim",
  "sso",
  "oauthProvider",
  "mcp",
  "deviceAuthorization",
  "cimd",
  "jwt",
  "bearer",
  "apiKey",
  "agentAuth",
  "captcha",
  "hibp",
  "i18n",
  "lastLoginMethod",
  "multiSession",
  "oauthProxy",
  "sentinel",
  "dashboard",
  "auditLogs",
  "openAPI",
  "stripe",
  "polar",
  "autumn",
  "dodoPayments",
  "creem",
  "chargebee",
  "commet",
  "dub",
  "testUtils",
]);

function fail(path: string, expected: string, actual: unknown): never {
  throw new TypeError(
    `invalid auth config: ${path} must be ${expected}, got ${String(actual)}`
  );
}

function isProduction(): boolean {
  return process.env["NODE_ENV"] === "production";
}

function checkPositiveInt(value: unknown, path: string): void {
  if (value === undefined) return;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    fail(path, "an integer >= 1", value);
  }
}

function checkBoolean(value: unknown, path: string): void {
  if (value !== undefined && typeof value !== "boolean") {
    fail(path, "a boolean", value);
  }
}

function checkString(value: unknown, path: string): void {
  if (value !== undefined && typeof value !== "string") {
    fail(path, "a string", value);
  }
}

function checkBasePath(value: unknown): void {
  if (value === undefined) return;
  if (typeof value !== "string" || !value.startsWith("/")) {
    fail("basePath", 'a path starting with "/"', value);
  }
}

function checkCookie(cookie: unknown, path: string): void {
  if (cookie === undefined) return;
  if (!isRecord(cookie)) fail(path, "an object", cookie);
  checkString(cookie["name"], `${path}.name`);
  checkBoolean(cookie["httpOnly"], `${path}.httpOnly`);
  checkBoolean(cookie["secure"], `${path}.secure`);
  if (
    cookie["sameSite"] !== undefined &&
    cookie["sameSite"] !== "lax" &&
    cookie["sameSite"] !== "strict" &&
    cookie["sameSite"] !== "none"
  ) {
    fail(
      `${path}.sameSite`,
      'one of "lax" | "strict" | "none"',
      cookie["sameSite"]
    );
  }
  checkString(cookie["path"], `${path}.path`);
  checkString(cookie["domain"], `${path}.domain`);
  if (cookie["sameSite"] === "none" && cookie["secure"] === false) {
    fail(`${path}.secure`, "true when sameSite is none", cookie["secure"]);
  }
}

function checkSession(session: unknown): void {
  if (session === undefined) return;
  if (!isRecord(session)) fail("session", "an object", session);
  checkPositiveInt(session["expiresIn"], "session.expiresIn");
  checkPositiveInt(session["updateAge"], "session.updateAge");
  checkPositiveInt(session["freshAge"], "session.freshAge");
  if (session["cookieCache"] !== undefined) {
    if (!isRecord(session["cookieCache"])) {
      fail("session.cookieCache", "an object", session["cookieCache"]);
    }
    checkBoolean(
      session["cookieCache"]["enabled"],
      "session.cookieCache.enabled"
    );
    checkPositiveInt(
      session["cookieCache"]["maxAge"],
      "session.cookieCache.maxAge"
    );
  }
  checkCookie(session["cookie"], "session.cookie");
}

function checkEmailAndPassword(value: unknown): void {
  if (value === undefined) return;
  if (!isRecord(value)) fail("emailAndPassword", "an object", value);
  if (typeof value["enabled"] !== "boolean") {
    fail("emailAndPassword.enabled", "a boolean", value["enabled"]);
  }
  checkPositiveInt(
    value["minPasswordLength"],
    "emailAndPassword.minPasswordLength"
  );
  checkBoolean(
    value["requireEmailVerification"],
    "emailAndPassword.requireEmailVerification"
  );
  checkBoolean(value["autoSignIn"], "emailAndPassword.autoSignIn");
}

function checkSocialProviders(value: unknown): void {
  if (value === undefined) return;
  if (!isRecord(value)) fail("socialProviders", "an object", value);
  for (const [name, provider] of Object.entries(value)) {
    const path = `socialProviders.${name}`;
    if (!isRecord(provider)) fail(path, "an object", provider);
    checkEnvRefs(
      {
        clientId: provider["clientIdEnv"],
        clientSecret: provider["clientSecretEnv"],
      },
      path
    );
    if (provider["scope"] !== undefined && !Array.isArray(provider["scope"])) {
      fail(`${path}.scope`, "an array of strings", provider["scope"]);
    }
  }
}

function checkSecondaryStorage(value: unknown): void {
  if (value === undefined) return;
  if (value === "kv") return;
  if (!isRecord(value)) fail("secondaryStorage", '"kv" or an object', value);
  if (value["kind"] === "kv") {
    checkString(value["namespace"], "secondaryStorage.namespace");
    return;
  }
  if (value["kind"] === "redis") {
    if (typeof value["urlEnv"] !== "string" || value["urlEnv"] === "") {
      fail(
        "secondaryStorage.urlEnv",
        "a non-empty env var name",
        value["urlEnv"]
      );
    }
    checkString(value["keyPrefix"], "secondaryStorage.keyPrefix");
    return;
  }
  fail("secondaryStorage.kind", '"kv" | "redis"', value["kind"]);
}

function checkRateLimit(value: unknown): void {
  if (value === undefined) return;
  if (!isRecord(value)) fail("rateLimit", "an object", value);
  checkBoolean(value["enabled"], "rateLimit.enabled");
  checkPositiveInt(value["window"], "rateLimit.window");
  checkPositiveInt(value["max"], "rateLimit.max");
  if (value["storage"] !== undefined) {
    const storage = value["storage"];
    if (
      storage !== "memory" &&
      storage !== "secondary-storage" &&
      storage !== "database"
    ) {
      fail(
        "rateLimit.storage",
        '"memory" | "secondary-storage" | "database"',
        storage
      );
    }
  }
  if (value["customRules"] !== undefined) {
    if (!isRecord(value["customRules"])) {
      fail("rateLimit.customRules", "an object", value["customRules"]);
    }
    for (const [path, rule] of Object.entries(value["customRules"])) {
      if (!isRecord(rule))
        fail(`rateLimit.customRules.${path}`, "an object", rule);
      checkPositiveInt(rule["window"], `rateLimit.customRules.${path}.window`);
      checkPositiveInt(rule["max"], `rateLimit.customRules.${path}.max`);
    }
  }
}

function checkPlugins(value: unknown): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) fail("plugins", "an array", value);
  const seen = new Set<string>();
  value.forEach((plugin, index) => {
    const path = `plugins[${index}]`;
    if (!isRecord(plugin)) fail(path, "an object", plugin);
    const kind = plugin["kind"];
    if (typeof kind !== "string" || !PLUGIN_KINDS.has(kind)) {
      fail(`${path}.kind`, "a known plugin kind", kind);
    }
    if (seen.has(kind)) fail(`${path}.kind`, "a unique plugin kind", kind);
    seen.add(kind);
    if (plugin["options"] !== undefined && !isRecord(plugin["options"])) {
      fail(`${path}.options`, "an object", plugin["options"]);
    }
  });
}

function checkAuthorization(value: unknown): void {
  if (value === undefined) return;
  if (!isRecord(value)) fail("authorization", "an object", value);
  if (value["provider"] !== undefined) {
    const provider = value["provider"];
    if (
      provider !== "admin" &&
      provider !== "organization" &&
      provider !== "both"
    ) {
      fail(
        "authorization.provider",
        '"admin" | "organization" | "both"',
        provider
      );
    }
  }
  if (value["abilities"] !== undefined) {
    if (!isRecord(value["abilities"])) {
      fail("authorization.abilities", "an object", value["abilities"]);
    }
    for (const [ability, mapping] of Object.entries(value["abilities"])) {
      if (!isRecord(mapping)) {
        fail(`authorization.abilities.${ability}`, "an object", mapping);
      }
      checkString(
        mapping["resource"],
        `authorization.abilities.${ability}.resource`
      );
      if (!Array.isArray(mapping["actions"])) {
        fail(
          `authorization.abilities.${ability}.actions`,
          "an array of strings",
          mapping["actions"]
        );
      }
    }
  }
  if (value["roles"] !== undefined && !isRecord(value["roles"])) {
    fail("authorization.roles", "an object", value["roles"]);
  }
  checkString(value["defaultRole"], "authorization.defaultRole");
}

/**
 * Validate an `auth` config section (the `loadConfig` section validator).
 * Throws `TypeError` on any shape violation; narrows to `AuthConfig`.
 */
export function validateAuthConfig(
  section: unknown
): asserts section is AuthConfig {
  if (!isRecord(section)) fail("auth", "an object", section);
  if (section["driver"] !== undefined && section["driver"] !== "better-auth") {
    fail(
      "auth.driver",
      '"better-auth" (native Kwiva auth was removed)',
      section["driver"]
    );
  }
  checkEnvRefs(section["env"], "auth.env");
  checkString(section["appName"], "appName");
  checkBasePath(section["basePath"]);
  checkString(section["baseURL"], "baseURL");
  if (
    section["providers"] !== undefined &&
    !Array.isArray(section["providers"])
  ) {
    fail("providers", "an array", section["providers"]);
  }
  checkEmailAndPassword(section["emailAndPassword"]);
  checkSocialProviders(section["socialProviders"]);
  checkSession(section["session"]);
  checkSecondaryStorage(section["secondaryStorage"]);
  checkRateLimit(section["rateLimit"]);
  checkPlugins(section["plugins"]);
  checkAuthorization(section["authorization"]);

  if (section["trustedOrigins"] !== undefined) {
    if (
      !Array.isArray(section["trustedOrigins"]) ||
      section["trustedOrigins"].some((origin) => typeof origin !== "string")
    ) {
      fail("trustedOrigins", "an array of strings", section["trustedOrigins"]);
    }
  }
  if (section["advanced"] !== undefined && !isRecord(section["advanced"])) {
    fail("advanced", "an object", section["advanced"]);
  }
  if (section["test"] !== undefined) {
    if (!isRecord(section["test"])) fail("test", "an object", section["test"]);
    checkBoolean(section["test"]["testUtils"], "test.testUtils");
  }

  if (isProduction()) {
    const env = section["env"] as Record<string, string> | undefined;
    const hasSecret =
      (env?.["secret"] !== undefined && env["secret"] !== "") ||
      (process.env["BETTER_AUTH_SECRET"] ?? "") !== "";
    if (!hasSecret) {
      fail("env.secret", "BETTER_AUTH_SECRET in production", undefined);
    }
    const plugins =
      (section["plugins"] as Array<{ kind?: unknown }> | undefined) ?? [];
    if (
      section["test"] !== undefined &&
      (section["test"] as Record<string, unknown>)["testUtils"] === true
    ) {
      fail("test.testUtils", "false in production", true);
    }
    if (plugins.some((plugin) => plugin.kind === "testUtils")) {
      fail("plugins", "no testUtils plugin in production", "testUtils");
    }
    const session = section["session"] as Record<string, unknown> | undefined;
    const cookie = session?.["cookie"] as Record<string, unknown> | undefined;
    const advanced = section["advanced"] as Record<string, unknown> | undefined;
    if (
      cookie?.["secure"] === false ||
      advanced?.["useSecureCookies"] === false
    ) {
      fail("session.cookie.secure", "true in production", false);
    }
  }
}
