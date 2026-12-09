// Client plugin construction, mirroring the server descriptors. The client
// side stays sealed too: generated `client/auth.ts` imports this wrapper.

import {
  adminClient,
  anonymousClient,
  deviceAuthorizationClient,
  emailOTPClient,
  jwtClient,
  lastLoginMethodClient,
  magicLinkClient,
  multiSessionClient,
  oneTapClient,
  organizationClient,
  phoneNumberClient,
  siweClient,
  twoFactorClient,
  usernameClient,
} from "better-auth/client/plugins";

import type { AuthPluginKind } from "../config/auth-config";

type PluginOptions = Record<string, unknown> | undefined;

function withOptions(options: PluginOptions): never {
  return (options ?? {}) as never;
}

/** Construct one BA client plugin, or undefined when there is no client half. */
export function clientPluginFor(
  kind: AuthPluginKind,
  options: PluginOptions
): unknown | undefined {
  switch (kind) {
    case "magicLink":
      return magicLinkClient();
    case "emailOTP":
      return emailOTPClient();
    case "twoFactor":
      return twoFactorClient(withOptions(options));
    case "username":
      return usernameClient();
    case "anonymous":
      return anonymousClient();
    case "phoneNumber":
      return phoneNumberClient();
    case "oneTap":
      return oneTapClient(withOptions(options));
    case "siwe":
      return siweClient();
    case "admin":
      return adminClient(withOptions(options));
    case "organization":
      return organizationClient(withOptions(options));
    case "jwt":
      return jwtClient();
    case "multiSession":
      return multiSessionClient();
    case "lastLoginMethod":
      return lastLoginMethodClient();
    case "deviceAuthorization":
      return deviceAuthorizationClient();
    default:
      return undefined;
  }
}
