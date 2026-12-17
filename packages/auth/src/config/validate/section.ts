// Top-level `auth` section validation.
//
// Wired into `loadConfig` as the section validator for `src/config/auth.ts`.
// Rejects unknown keys (typos), removed keys (with a migration hint), bad
// shapes and unsafe production settings.

import { checkEnvRefs, isRecord } from "@kwivajs/core";

import type { AuthConfig } from "../auth-config";
import { checkAuthorization } from "./authorization";
import { assertKnownKeys, assertRemoved, fail } from "./helpers";
import {
  checkAccount,
  checkAdvanced,
  checkUser,
  checkVerification,
} from "./models";
import { checkNestedAuthConfig } from "./nested";
import { validatePlugins } from "./plugins";
import { checkAuthPages } from "./pages";
import { checkProductionAuthConfig } from "./production";
import { validateProviders } from "./providers";

/** Every key the auth section accepts. */
const AUTH_SECTION_KEYS: ReadonlySet<string> = new Set([
  "appName",
  "basePath",
  "env",
  "providers",
  "plugins",
  "emailVerification",
  "session",
  "secondaryStorage",
  "rateLimit",
  "trustedOrigins",
  "advanced",
  "authorization",
  "client",
  "test",
  "user",
  "account",
  "verification",
  "hooks",
  "telemetry",
  "disabledPaths",
  "experimental",
  "onAPIError",
  "logger",
  "pages",
]);

/** Keys removed by the Better Auth cutover, with their replacement. */
const REMOVED_KEYS: Readonly<Record<string, string>> = {
  driver: "Better Auth is the only engine; delete the key",
  baseURL:
    "the engine reads BETTER_AUTH_URL; set client.baseURL for the browser",
  emailAndPassword: "providers: [emailPassword({ ... })]",
  socialProviders: 'providers: [oauth("github", { ... })]',
};

function checkBasePath(value: unknown): void {
  if (value === undefined) return;
  if (typeof value !== "string" || !value.startsWith("/")) {
    fail("auth.basePath", 'a path starting with "/"', value);
  }
}

function checkAppName(value: unknown): void {
  if (value !== undefined && typeof value !== "string") {
    fail("auth.appName", "a string", value);
  }
}

/**
 * Validate an `auth` config section (the `loadConfig` section validator).
 * Throws `TypeError` on any shape violation; narrows to `AuthConfig`.
 */
export function validateAuthConfig(
  section: unknown
): asserts section is AuthConfig {
  if (!isRecord(section)) fail("auth", "an object", section);
  assertRemoved(section, REMOVED_KEYS, "auth");
  assertKnownKeys(section, AUTH_SECTION_KEYS, "auth");

  checkAppName(section["appName"]);
  checkBasePath(section["basePath"]);
  checkEnvRefs(section["env"], "auth.env");
  validateProviders(section["providers"]);
  validatePlugins(section["plugins"]);

  if (section["trustedOrigins"] !== undefined) {
    const origins = section["trustedOrigins"];
    if (
      !Array.isArray(origins) ||
      origins.some((origin) => typeof origin !== "string")
    ) {
      fail("auth.trustedOrigins", "an array of strings", origins);
    }
  }

  checkNestedAuthConfig(section as unknown as AuthConfig);
  checkAdvanced(section["advanced"]);
  checkUser(section["user"]);
  checkAccount(section["account"]);
  checkVerification(section["verification"]);
  checkAuthorization(section["authorization"]);
  checkAuthPages(section["pages"]);

  checkProductionAuthConfig(section);
}
