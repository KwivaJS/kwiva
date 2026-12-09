// Server plugin construction. BA plugin functions stay sealed here; apps
// select a plugin by descriptor kind and never import `better-auth`.
//
// Every branch is one descriptor kind. Kinds with no plugin in the installed
// BA version are descriptor-only: they are accepted by config validation and
// reported by `buildPlugins` as skipped, never silently constructed.

import {
  admin,
  anonymous,
  bearer,
  captcha,
  deviceAuthorization,
  emailOTP,
  genericOAuth,
  haveIBeenPwned,
  jwt,
  lastLoginMethod,
  magicLink,
  multiSession,
  oAuthProxy,
  oneTap,
  openAPI,
  organization,
  phoneNumber,
  siwe,
  testUtils,
  twoFactor,
  username,
} from "better-auth/plugins";

import type { AuthPluginKind } from "../config/auth-config";

type PluginOptions = Record<string, unknown> | undefined;

function withOptions(options: PluginOptions): never {
  return (options ?? {}) as never;
}

/** Construct one BA server plugin, or undefined when descriptor-only. */
export function serverPluginFor(
  kind: AuthPluginKind,
  options: PluginOptions
): unknown | undefined {
  switch (kind) {
    case "magicLink":
      return magicLink(withOptions(options));
    case "emailOTP":
      return emailOTP(withOptions(options));
    case "twoFactor":
      return twoFactor(withOptions(options));
    case "username":
      return username(withOptions(options));
    case "anonymous":
      return anonymous(withOptions(options));
    case "phoneNumber":
      return phoneNumber(withOptions(options));
    case "genericOAuth":
      return genericOAuth(withOptions(options));
    case "oneTap":
      return oneTap(withOptions(options));
    case "siwe":
      return siwe(withOptions(options));
    case "admin":
      return admin(withOptions(options));
    case "organization":
      return organization(withOptions(options));
    case "jwt":
      return jwt(withOptions(options));
    case "bearer":
      return bearer(withOptions(options));
    case "multiSession":
      return multiSession(withOptions(options));
    case "oauthProxy":
      return oAuthProxy(withOptions(options));
    case "captcha":
      return captcha(withOptions(options));
    case "hibp":
      return haveIBeenPwned(withOptions(options));
    case "lastLoginMethod":
      return lastLoginMethod(withOptions(options));
    case "openAPI":
      return openAPI(withOptions(options));
    case "deviceAuthorization":
      return deviceAuthorization(withOptions(options));
    case "testUtils":
      return testUtils(withOptions(options));
    default:
      return undefined;
  }
}
