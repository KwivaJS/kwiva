// Plugin descriptors: engine plugin families plus the capability list.
//
// Identity providers (email/password, magic link, OAuth, passkey, ...) live in
// `providers` and own their options there. The `plugins` config list is for
// capabilities (admin/organization ACL, 2FA, billing, infrastructure); a
// provider-backed kind in that list is rejected by validation. This union
// stays complete because provider normalization maps into the same engine
// plugin names.

import type { AuthProviderKind } from "./providers/descriptor";

/** Every plugin family Kwiva can describe (providers included: they map in). */
export const AUTH_PLUGIN_KINDS = [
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
] as const;

/** Every plugin family Kwiva can describe. */
export type AuthPluginKind = (typeof AUTH_PLUGIN_KINDS)[number];

/** Any auth feature that can carry an engine plugin (provider or capability). */
export type AuthFeatureKind = AuthPluginKind | AuthProviderKind;

/** One selected plugin. Options are validated per kind where security matters. */
export interface AuthPluginConfig<K extends AuthPluginKind = AuthPluginKind> {
  readonly kind: K;
  readonly options?: Record<string, unknown>;
}

/** `plugin("admin", { defaultRole: "user" })` — capability descriptor. */
export function plugin<K extends AuthPluginKind>(
  kind: K,
  options?: Record<string, unknown>
): AuthPluginConfig<K> {
  return options === undefined ? { kind } : { kind, options };
}
