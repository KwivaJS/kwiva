// Plugin descriptor assembly. Deterministic order: identity/auth plugins first,
// admin/org next, billing/infra last, testUtils last and only in test.

import type { AuthPluginConfig, AuthPluginKind } from "../config/auth-config";
import { clientPluginFor } from "./client-plugins";
import { serverPluginFor } from "./server-plugins";

/** Result of resolving the configured descriptors against BA. */
export interface BuiltPlugins {
  serverPlugins: unknown[];
  clientPlugins: unknown[];
  /** Descriptor kinds accepted but not constructible in this BA version. */
  skipped: AuthPluginKind[];
}

const ORDER: AuthPluginKind[] = [
  "magicLink",
  "emailOTP",
  "username",
  "anonymous",
  "phoneNumber",
  "passkey",
  "oneTap",
  "siwe",
  "oneTimeToken",
  "genericOAuth",
  "twoFactor",
  "multiSession",
  "bearer",
  "jwt",
  "apiKey",
  "captcha",
  "hibp",
  "i18n",
  "lastLoginMethod",
  "admin",
  "organization",
  "scim",
  "sso",
  "oauthProvider",
  "mcp",
  "deviceAuthorization",
  "cimd",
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
  "agentAuth",
  "testUtils",
];

function rank(kind: AuthPluginKind): number {
  const index = ORDER.indexOf(kind);
  return index === -1 ? ORDER.length : index;
}

/**
 * Build server/client plugins from descriptors. Duplicate kinds are rejected
 * by `validateAuthConfig`; ordering is deterministic here.
 */
export function buildPlugins(
  descriptors: readonly AuthPluginConfig[] = []
): BuiltPlugins {
  const sorted = [...descriptors].sort((a, b) => rank(a.kind) - rank(b.kind));
  const serverPlugins: unknown[] = [];
  const clientPlugins: unknown[] = [];
  const skipped: AuthPluginKind[] = [];
  for (const descriptor of sorted) {
    const server = serverPluginFor(descriptor.kind, descriptor.options);
    if (server === undefined) {
      skipped.push(descriptor.kind);
      continue;
    }
    serverPlugins.push(server);
    const client = clientPluginFor(descriptor.kind, descriptor.options);
    if (client !== undefined) clientPlugins.push(client);
  }
  return { serverPlugins, clientPlugins, skipped };
}
