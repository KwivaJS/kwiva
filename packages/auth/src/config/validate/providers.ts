// Provider descriptor validation.
//
// Checks the list shape, known/unique kinds, per-kind option ranges and OAuth
// env refs. `oauth()` may omit env names (defaults are derived), but a
// provided name must be a valid env reference, never a literal secret.

import { checkEnvRefs, isRecord } from "@kwivajs/core";

import {
  AUTH_PROVIDER_KINDS,
  type AuthProviderDescriptor,
} from "../providers/descriptor";
import {
  checkBoolean,
  checkNonEmptyString,
  checkPositiveInt,
  fail,
} from "./helpers";

const KNOWN_KINDS: ReadonlySet<string> = new Set(AUTH_PROVIDER_KINDS);

function checkOptions(kind: string, options: Record<string, unknown>): void {
  const path = "providers";
  switch (kind) {
    case "emailPassword":
      checkPositiveInt(
        options["minPasswordLength"],
        `${path}.emailPassword.minPasswordLength`
      );
      checkPositiveInt(
        options["maxPasswordLength"],
        `${path}.emailPassword.maxPasswordLength`
      );
      if (
        typeof options["minPasswordLength"] === "number" &&
        typeof options["maxPasswordLength"] === "number" &&
        options["minPasswordLength"] > options["maxPasswordLength"]
      ) {
        fail(
          `${path}.emailPassword.maxPasswordLength`,
          ">= minPasswordLength",
          options["maxPasswordLength"]
        );
      }
      checkBoolean(
        options["requireEmailVerification"],
        `${path}.emailPassword.requireEmailVerification`
      );
      checkBoolean(options["autoSignIn"], `${path}.emailPassword.autoSignIn`);
      checkPositiveInt(
        options["resetPasswordTokenExpiresIn"],
        `${path}.emailPassword.resetPasswordTokenExpiresIn`
      );
      break;
    case "magicLink":
      checkPositiveInt(options["expiresIn"], `${path}.magicLink.expiresIn`);
      checkBoolean(options["disableSignUp"], `${path}.magicLink.disableSignUp`);
      break;
    case "emailOtp":
      checkPositiveInt(options["expiresIn"], `${path}.emailOtp.expiresIn`);
      checkPositiveInt(options["otpLength"], `${path}.emailOtp.otpLength`);
      checkBoolean(options["disableSignUp"], `${path}.emailOtp.disableSignUp`);
      break;
    default:
      break;
  }
}

/**
 * Validate `auth.providers`. Narrows to the descriptor array on success.
 * Duplicate kinds and duplicate OAuth provider names are rejected.
 */
export function validateProviders(
  value: unknown
): asserts value is AuthProviderDescriptor[] {
  if (value === undefined) return;
  if (!Array.isArray(value)) fail("providers", "an array", value);
  const seen = new Set<string>();
  const oauthNames = new Set<string>();
  value.forEach((entry: unknown, index: number) => {
    const path = `providers[${index}]`;
    if (!isRecord(entry)) fail(path, "an object", entry);
    const kind = entry["kind"];
    if (typeof kind !== "string" || !KNOWN_KINDS.has(kind)) {
      fail(`${path}.kind`, "a known provider kind", kind);
    }
    // OAuth is the one kind that may repeat: each entry names a different
    // social provider (names are checked for uniqueness below).
    if (kind !== "oauth" && seen.has(kind)) {
      fail(`${path}.kind`, "a unique provider kind", kind);
    }
    seen.add(kind);
    const options = entry["options"] ?? {};
    if (!isRecord(options)) fail(`${path}.options`, "an object", options);
    checkOptions(kind, options);
    if (kind === "oauth") {
      const name = entry["provider"];
      checkNonEmptyString(name, `${path}.provider`);
      if (typeof name === "string") {
        if (oauthNames.has(name)) {
          fail(`${path}.provider`, "a unique OAuth provider name", name);
        }
        oauthNames.add(name);
      }
      const refs: Record<string, string> = {};
      if (options["clientIdEnv"] !== undefined) {
        refs["clientId"] = options["clientIdEnv"] as string;
      }
      if (options["clientSecretEnv"] !== undefined) {
        refs["clientSecret"] = options["clientSecretEnv"] as string;
      }
      checkEnvRefs(refs, `${path}.oauth`);
    }
  });
}
