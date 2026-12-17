// Nested auth section validation: session, cookies, email verification,
// secondary storage, rate limits, client and engine extras.

import { isRecord } from "@kwivajs/core";

import type { AuthConfig } from "../auth-config";
import {
  assertKnownKeys,
  checkBoolean,
  checkPositiveInt,
  checkRecord,
  checkString,
  checkStringArray,
  fail,
} from "./helpers";

const SESSION_KEYS = new Set([
  "expiresIn",
  "updateAge",
  "freshAge",
  "cookieCache",
  "cookie",
  "storeSessionInDatabase",
  "preserveSessionInDatabase",
  "disableRefresh",
  "deferSessionRefresh",
]);
const COOKIE_CACHE_KEYS = new Set(["enabled", "maxAge", "strategy"]);
const COOKIE_KEYS = new Set([
  "name",
  "httpOnly",
  "secure",
  "sameSite",
  "path",
  "domain",
]);
const EMAIL_VERIFICATION_KEYS = new Set([
  "sendVerificationEmail",
  "autoSignInAfterVerification",
  "sendOnSignUp",
  "sendOnSignIn",
  "expiresIn",
]);
const RATE_LIMIT_KEYS = new Set([
  "enabled",
  "window",
  "max",
  "customRules",
  "storage",
  "modelName",
]);
const CLIENT_KEYS = new Set(["baseURL", "plugins", "inferAdditionalFields"]);
const TEST_KEYS = new Set(["testUtils"]);
const HOOKS_KEYS = new Set(["before", "after"]);
const TELEMETRY_KEYS = new Set(["enabled"]);

/** Cookie attributes shared by `session.cookie` and advanced defaults. */
export function checkCookie(cookie: unknown, path: string): void {
  const record = checkRecord(cookie, path);
  if (record === undefined) return;
  assertKnownKeys(record, COOKIE_KEYS, path);
  checkString(record["name"], `${path}.name`);
  checkBoolean(record["httpOnly"], `${path}.httpOnly`);
  checkBoolean(record["secure"], `${path}.secure`);
  if (
    record["sameSite"] !== undefined &&
    record["sameSite"] !== "lax" &&
    record["sameSite"] !== "strict" &&
    record["sameSite"] !== "none"
  ) {
    fail(
      `${path}.sameSite`,
      'one of "lax" | "strict" | "none"',
      record["sameSite"]
    );
  }
  checkString(record["path"], `${path}.path`);
  checkString(record["domain"], `${path}.domain`);
  if (record["sameSite"] === "none" && record["secure"] === false) {
    fail(`${path}.secure`, "true when sameSite is none", record["secure"]);
  }
}

export function checkSession(session: unknown): void {
  const record = checkRecord(session, "session");
  if (record === undefined) return;
  assertKnownKeys(record, SESSION_KEYS, "session");
  checkPositiveInt(record["expiresIn"], "session.expiresIn");
  checkPositiveInt(record["updateAge"], "session.updateAge");
  checkPositiveInt(record["freshAge"], "session.freshAge");
  checkBoolean(
    record["storeSessionInDatabase"],
    "session.storeSessionInDatabase"
  );
  checkBoolean(
    record["preserveSessionInDatabase"],
    "session.preserveSessionInDatabase"
  );
  checkBoolean(record["disableRefresh"], "session.disableRefresh");
  checkBoolean(record["deferSessionRefresh"], "session.deferSessionRefresh");
  const cache = checkRecord(record["cookieCache"], "session.cookieCache");
  if (cache !== undefined) {
    assertKnownKeys(cache, COOKIE_CACHE_KEYS, "session.cookieCache");
    checkBoolean(cache["enabled"], "session.cookieCache.enabled");
    checkPositiveInt(cache["maxAge"], "session.cookieCache.maxAge");
    if (
      cache["strategy"] !== undefined &&
      cache["strategy"] !== "compact" &&
      cache["strategy"] !== "jwt" &&
      cache["strategy"] !== "jwe"
    ) {
      fail(
        "session.cookieCache.strategy",
        'one of "compact" | "jwt" | "jwe"',
        cache["strategy"]
      );
    }
  }
  checkCookie(record["cookie"], "session.cookie");
}

export function checkEmailVerification(value: unknown): void {
  const record = checkRecord(value, "emailVerification");
  if (record === undefined) return;
  assertKnownKeys(record, EMAIL_VERIFICATION_KEYS, "emailVerification");
  checkBoolean(
    record["autoSignInAfterVerification"],
    "emailVerification.autoSignInAfterVerification"
  );
  checkBoolean(record["sendOnSignUp"], "emailVerification.sendOnSignUp");
  checkBoolean(record["sendOnSignIn"], "emailVerification.sendOnSignIn");
  checkPositiveInt(record["expiresIn"], "emailVerification.expiresIn");
}

export function checkSecondaryStorage(value: unknown): void {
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

export function checkRateLimit(value: unknown): void {
  const record = checkRecord(value, "rateLimit");
  if (record === undefined) return;
  assertKnownKeys(record, RATE_LIMIT_KEYS, "rateLimit");
  checkBoolean(record["enabled"], "rateLimit.enabled");
  checkPositiveInt(record["window"], "rateLimit.window");
  checkPositiveInt(record["max"], "rateLimit.max");
  checkString(record["modelName"], "rateLimit.modelName");
  if (record["storage"] !== undefined) {
    const storage = record["storage"];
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
  const rules = checkRecord(record["customRules"], "rateLimit.customRules");
  if (rules !== undefined) {
    for (const [path, rule] of Object.entries(rules)) {
      if (!isRecord(rule)) {
        fail(`rateLimit.customRules.${path}`, "an object", rule);
      }
      checkPositiveInt(rule["window"], `rateLimit.customRules.${path}.window`);
      checkPositiveInt(rule["max"], `rateLimit.customRules.${path}.max`);
    }
  }
}

export function checkClient(value: unknown): void {
  const record = checkRecord(value, "client");
  if (record === undefined) return;
  assertKnownKeys(record, CLIENT_KEYS, "client");
  checkString(record["baseURL"], "client.baseURL");
  checkStringArray(record["plugins"], "client.plugins");
  checkBoolean(record["inferAdditionalFields"], "client.inferAdditionalFields");
}

export function checkTest(value: unknown): void {
  const record = checkRecord(value, "test");
  if (record === undefined) return;
  assertKnownKeys(record, TEST_KEYS, "test");
  checkBoolean(record["testUtils"], "test.testUtils");
}

/** Hooks, telemetry, disabled paths and experimental passthroughs. */
export function checkEngineExtras(section: Record<string, unknown>): void {
  const hooks = checkRecord(section["hooks"], "hooks");
  if (hooks !== undefined) assertKnownKeys(hooks, HOOKS_KEYS, "hooks");
  const telemetry = checkRecord(section["telemetry"], "telemetry");
  if (telemetry !== undefined) {
    assertKnownKeys(telemetry, TELEMETRY_KEYS, "telemetry");
    checkBoolean(telemetry["enabled"], "telemetry.enabled");
  }
  checkStringArray(section["disabledPaths"], "disabledPaths");
  checkRecord(section["experimental"], "experimental");
}

/** Nested checks shared by the top-level section validator. */
export function checkNestedAuthConfig(section: AuthConfig): void {
  const record = section as Record<string, unknown>;
  checkSession(record["session"]);
  checkEmailVerification(record["emailVerification"]);
  checkSecondaryStorage(record["secondaryStorage"]);
  checkRateLimit(record["rateLimit"]);
  checkClient(record["client"]);
  checkTest(record["test"]);
  checkEngineExtras(record);
}
