// Mail section validation — `src/config/mail.ts` (ADR-0013).

import { checkEnvRefs } from "@kwivajs/core";

import type { MailConfig } from "./config";

/** Built-ins; other names must be registered via `registerMailTransport`. */
export const BUILTIN_TRANSPORTS: ReadonlySet<string> = new Set([
  "memory",
  "console",
  "smtp",
  "sendgrid",
  "resend",
]);

/**
 * Validate a `mail` config section and return its normalized shape.
 * Throws `TypeError` on a malformed value so boot fails loudly.
 */
export function validateMailConfig(section: unknown): MailConfig {
  if (
    typeof section !== "object" ||
    section === null ||
    Array.isArray(section)
  ) {
    throw new TypeError("mail config must be an object");
  }
  const input = section as Record<string, unknown>;
  const config: MailConfig = {};
  const transport = input["transport"];
  if (transport !== undefined) {
    if (typeof transport !== "string" || transport.length === 0) {
      throw new TypeError("mail.transport must be a non-empty string");
    }
    config.transport = transport;
  }
  const from = input["from"];
  if (from !== undefined) {
    if (typeof from !== "string" || from.length === 0) {
      throw new TypeError("mail.from must be a non-empty string");
    }
    config.from = from;
  }
  checkEnvRefs(input["env"], "mail.env");
  if (input["env"] !== undefined) {
    config.env = input["env"] as MailConfig["env"];
  }
  return config;
}
