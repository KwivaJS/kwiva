// Provider factories: one helper per login method.
//
// Every helper returns a plain frozen descriptor (`{ kind, options }`); the
// engine stays sealed inside `@kwivajs/auth`. Calling with no arguments is
// always valid and yields the documented defaults.

import type {
  AuthProviderDescriptor,
  AuthProviderKind,
  AuthProviderOptions,
  EmailOtpProviderOptions,
  EmailPasswordProviderOptions,
  MagicLinkProviderOptions,
  OAuthProviderOptions,
  ProviderPluginOptions,
} from "./descriptor";

function descriptor<K extends AuthProviderKind>(
  kind: K,
  options: AuthProviderOptions<K>
): AuthProviderDescriptor<K> {
  return Object.freeze({ kind, options });
}

/** `emailPassword()` — email/password identity (min length, reset sender...). */
export function emailPassword(
  options: EmailPasswordProviderOptions = {}
): AuthProviderDescriptor<"emailPassword"> {
  return descriptor("emailPassword", options);
}

/** `magicLink()` — passwordless email links. */
export function magicLink(
  options: MagicLinkProviderOptions = {}
): AuthProviderDescriptor<"magicLink"> {
  return descriptor("magicLink", options);
}

/** `emailOtp()` — one-time codes sent by email. */
export function emailOtp(
  options: EmailOtpProviderOptions = {}
): AuthProviderDescriptor<"emailOtp"> {
  return descriptor("emailOtp", options);
}

/** OAuth descriptor: the provider name plus env-referenced credentials. */
export interface OAuthProviderDescriptor extends AuthProviderDescriptor<"oauth"> {
  readonly provider: string;
}

/**
 * `oauth("github", { scope: ["read:user"] })` — social login. Credentials
 * default to `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` env var names.
 */
export function oauth(
  provider: string,
  options: OAuthProviderOptions = {}
): OAuthProviderDescriptor {
  return Object.freeze({ kind: "oauth", provider, options });
}

/** `passkey()` — WebAuthn sign-in. */
export function passkey(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"passkey"> {
  return descriptor("passkey", options);
}

/** `username()` — username + password identity. */
export function username(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"username"> {
  return descriptor("username", options);
}

/** `phoneNumber()` — SMS OTP identity. */
export function phoneNumber(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"phoneNumber"> {
  return descriptor("phoneNumber", options);
}

/** `anonymous()` — ephemeral guest sessions. */
export function anonymous(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"anonymous"> {
  return descriptor("anonymous", options);
}

/** `oneTap()` — Google One Tap. */
export function oneTap(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"oneTap"> {
  return descriptor("oneTap", options);
}

/** `siwe()` — Sign-In with Ethereum. */
export function siwe(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"siwe"> {
  return descriptor("siwe", options);
}

/** `oneTimeToken()` — single-use tokens. */
export function oneTimeToken(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"oneTimeToken"> {
  return descriptor("oneTimeToken", options);
}

/** `genericOAuth()` — any OAuth2/OIDC provider configured at runtime. */
export function genericOAuth(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"genericOAuth"> {
  return descriptor("genericOAuth", options);
}

/** `apiKey()` — API key identity. */
export function apiKey(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"apiKey"> {
  return descriptor("apiKey", options);
}

/** `bearer()` — Bearer token identity. */
export function bearer(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"bearer"> {
  return descriptor("bearer", options);
}

/** `jwt()` — JWT-based sessions. */
export function jwt(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"jwt"> {
  return descriptor("jwt", options);
}

/** `multiSession()` — several concurrent accounts per browser. */
export function multiSession(
  options: ProviderPluginOptions = {}
): AuthProviderDescriptor<"multiSession"> {
  return descriptor("multiSession", options);
}
