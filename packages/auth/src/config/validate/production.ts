// Production fail-closed rules for the auth section.
//
// A production app must have a secret, must not expose test helpers and must
// not ship insecure cookies. These checks run after shape validation.

import { fail } from "./helpers";

/** Validate production-only constraints on an already shape-checked section. */
export function checkProductionAuthConfig(
  section: Record<string, unknown>
): void {
  if (process.env["NODE_ENV"] !== "production") return;

  const env = section["env"] as Record<string, string> | undefined;
  const hasSecret =
    (env?.["secret"] !== undefined && env["secret"] !== "") ||
    (process.env["BETTER_AUTH_SECRET"] ?? "") !== "";
  if (!hasSecret) {
    fail("env.secret", "BETTER_AUTH_SECRET in production", undefined);
  }

  const test = section["test"] as Record<string, unknown> | undefined;
  if (test?.["testUtils"] === true) {
    fail("test.testUtils", "false in production", true);
  }
  const plugins = section["plugins"] as Array<{ kind?: unknown }> | undefined;
  if (plugins?.some((entry) => entry.kind === "testUtils") === true) {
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

  const providers = section["providers"] as
    Array<{ kind?: string; options?: Record<string, unknown> }> | undefined;
  const emailPassword = providers?.find(
    (provider) => provider.kind === "emailPassword"
  );
  const minLength = emailPassword?.options?.["minPasswordLength"];
  if (typeof minLength === "number" && minLength < 8) {
    fail(
      "providers.emailPassword.minPasswordLength",
      ">= 8 in production",
      minLength
    );
  }
}
