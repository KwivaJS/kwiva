// Auth config section — the `src/config/auth.ts` section type (ADR-0013).
//
// No `defineAuth` factory: auth is configuration, not a construct. The section
// is BA-backed; Better Auth itself stays sealed inside `@kwiva/auth` and app
// code only ever sees the types and descriptors declared here.

import type { EnvRefs } from "@kwiva/core";

import type { Policy } from "../policy/define-policy";
import type { PolicyRegistryLike } from "../policy/registry";

/** Cookie options mapped onto Better Auth's session cookie settings. */
export interface AuthCookieOptions {
  name?: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none";
  path?: string;
  domain?: string;
}

/** Session/cookie settings (Better Auth lifetimes are in seconds). */
export interface AuthSessionConfig {
  /** Session lifetime in seconds. */
  expiresIn?: number;
  /** How often the session is refreshed, in seconds. */
  updateAge?: number;
  /** Short-lived signed cookie cache in front of the session table. */
  cookieCache?: { enabled: boolean; maxAge?: number };
  /** Freshness window for sensitive operations, in seconds. */
  freshAge?: number;
  cookie?: AuthCookieOptions;
}

/** Email/password identity. */
export interface EmailPasswordConfig {
  enabled: boolean;
  minPasswordLength?: number;
  requireEmailVerification?: boolean;
  autoSignIn?: boolean;
  /** App-supplied reset sender (receives the BA callback payload). */
  sendResetPassword?: unknown;
  /** App-supplied duplicate-signup hook. */
  onExistingUserSignUp?: unknown;
}

/** Social OAuth provider: credentials are env refs, never literals. */
export interface SocialProviderConfig {
  clientIdEnv: string;
  clientSecretEnv: string;
  scope?: string[];
  [key: string]: unknown;
}

/** Email verification settings. */
export interface EmailVerificationConfig {
  sendVerificationEmail?: unknown;
  autoSignInAfterVerification?: boolean;
  sendOnSignUp?: boolean;
}

/** Secondary storage selector for sessions, rate limits and verification. */
export type SecondaryStorageConfig =
  | "kv"
  | { kind: "kv"; namespace?: string }
  | { kind: "redis"; urlEnv: string; keyPrefix?: string };

/** Rate-limit settings (Better Auth window semantics). */
export interface AuthRateLimitConfig {
  enabled?: boolean;
  /** Window length in seconds (BA default 10). */
  window?: number;
  /** Max requests per window (BA default 100). */
  max?: number;
  /** Extra per-path rules keyed by BA path. */
  customRules?: Record<string, { window: number; max: number }>;
  /** Storage selector; defaults to the secondary storage when configured. */
  storage?: "memory" | "secondary-storage" | "database";
}

/** Advanced options intentionally exposed by Kwiva. */
export interface AuthAdvancedConfig {
  database?: {
    joins?: boolean;
    validateSchema?: boolean;
    schemaName?: string;
  };
  cookies?: unknown;
  ipAddress?: {
    ipAddressHeaders?: string[];
    disableIpTracking?: boolean;
  };
  useSecureCookies?: boolean;
  generateId?: unknown;
}

/** Every plugin family Kwiva can describe. */
export type AuthPluginKind =
  | "twoFactor"
  | "magicLink"
  | "emailOTP"
  | "passkey"
  | "username"
  | "anonymous"
  | "phoneNumber"
  | "genericOAuth"
  | "oneTap"
  | "siwe"
  | "oneTimeToken"
  | "admin"
  | "organization"
  | "scim"
  | "sso"
  | "oauthProvider"
  | "mcp"
  | "deviceAuthorization"
  | "cimd"
  | "jwt"
  | "bearer"
  | "apiKey"
  | "agentAuth"
  | "captcha"
  | "hibp"
  | "i18n"
  | "lastLoginMethod"
  | "multiSession"
  | "oauthProxy"
  | "sentinel"
  | "dashboard"
  | "auditLogs"
  | "openAPI"
  | "stripe"
  | "polar"
  | "autumn"
  | "dodoPayments"
  | "creem"
  | "chargebee"
  | "commet"
  | "dub"
  | "testUtils";

/** One selected plugin. Options are validated per kind where security matters. */
export interface AuthPluginConfig {
  kind: AuthPluginKind;
  options?: Record<string, unknown>;
}

/** Ability -> BA resource/action mapping used by the authorization bridge. */
export interface AuthAbilityMapping {
  resource: string;
  actions: string[];
  scope?: "user" | "organization";
}

/** AuthZ config: Kwiva policies plus the BA admin/org bridge. */
export interface AuthAuthorizationConfig {
  /** Source of role/ACL truth. */
  provider?: "admin" | "organization" | "both";
  /** Ability name -> BA resource/action mapping. */
  abilities?: Record<string, AuthAbilityMapping>;
  /** Role -> BA statements (`{ resource: [actions] }`). */
  roles?: Record<string, Record<string, string[]>>;
  /** Role granted to new users (admin plugin). */
  defaultRole?: string;
  /** Admin user ids bootstrapped by the admin plugin. */
  adminUserIds?: string[];
  /** Organization plugin toggles. */
  organization?: {
    creatorRole?: string;
    dynamicAccessControl?: {
      enabled: boolean;
      maximumRolesPerOrganization?: number;
    };
  };
  /** Explicit Kwiva policies remain row-aware. */
  policies?: PolicyRegistryLike | Record<string, Policy<never>>;
}

/** Client-side settings used by the generated auth client. */
export interface AuthClientConfig {
  baseURL?: string;
  plugins?: AuthPluginKind[];
  inferAdditionalFields?: boolean;
}

/** Test-only settings, rejected in production. */
export interface AuthTestConfig {
  testUtils?: boolean;
}

/**
 * `src/config/auth.ts`: the BA-backed auth section. `providers` remains a
 * source-compatible convenience descriptor list.
 */
export interface AuthConfig {
  /** App name shown by Better Auth. */
  appName?: string;
  /** Fixed to Better Auth; retained for migration diagnostics. */
  driver?: "better-auth";
  /** Mount path for the BA handler. Default `/api/auth`. */
  basePath?: string;
  /** Public base URL advertised to BA. */
  baseURL?: string;
  /** Env var names for secrets and provider credentials. */
  env?: EnvRefs;
  /** Source-compatible provider descriptors. */
  providers?: AuthProviderConfig[];
  emailAndPassword?: EmailPasswordConfig;
  socialProviders?: Record<string, SocialProviderConfig>;
  emailVerification?: EmailVerificationConfig;
  session?: AuthSessionConfig;
  secondaryStorage?: SecondaryStorageConfig;
  rateLimit?: AuthRateLimitConfig;
  trustedOrigins?: string[];
  advanced?: AuthAdvancedConfig;
  plugins?: AuthPluginConfig[];
  authorization?: AuthAuthorizationConfig;
  client?: AuthClientConfig;
  test?: AuthTestConfig;
}

/** Password identity descriptor (`providers: [emailPassword()]`). */
export interface EmailPasswordProviderConfig {
  kind: "emailPassword";
}

/** Magic-link identity descriptor. */
export interface MagicLinkProviderConfig {
  kind: "magicLink";
}

/** Social OAuth descriptor. */
export interface OAuthProviderConfig {
  kind: "oauth";
  provider: string;
}

export type AuthProviderConfig =
  EmailPasswordProviderConfig | MagicLinkProviderConfig | OAuthProviderConfig;

/** `emailPassword()` — enable password identity. */
export function emailPassword(): EmailPasswordProviderConfig {
  return { kind: "emailPassword" };
}

/** `magicLink()` — enable the magic-link plugin. */
export function magicLink(): MagicLinkProviderConfig {
  return { kind: "magicLink" };
}

/** `oauth(provider)` — register a social OAuth provider. */
export function oauth(provider: string): OAuthProviderConfig {
  return { kind: "oauth", provider };
}

/** `appName`/`basePath` defaults applied before the server is built. */
export interface NormalizedAuthConfig extends AuthConfig {
  appName: string;
  basePath: string;
  driver: "better-auth";
}

/**
 * Apply defaults and fold the provider descriptors into the BA-shaped fields.
 * Validation stays in `validateAuthConfig`; this only normalizes.
 */
export function normalizeAuthConfig(section: AuthConfig): NormalizedAuthConfig {
  const plugins = [...(section.plugins ?? [])];
  const emailAndPassword = section.emailAndPassword;
  const socialProviders = { ...section.socialProviders };
  let passwordEnabled = emailAndPassword?.enabled === true;
  for (const provider of section.providers ?? []) {
    if (provider.kind === "emailPassword") passwordEnabled = true;
    if (
      provider.kind === "magicLink" &&
      !plugins.some((p) => p.kind === "magicLink")
    ) {
      plugins.push({ kind: "magicLink" });
    }
    if (provider.kind === "oauth") {
      const name = provider.provider.toUpperCase().replace(/[^A-Z0-9]/g, "_");
      socialProviders[provider.provider] ??= {
        clientIdEnv: `${name}_CLIENT_ID`,
        clientSecretEnv: `${name}_CLIENT_SECRET`,
      };
    }
  }
  return {
    ...section,
    appName: section.appName ?? "Kwiva",
    basePath: section.basePath ?? "/api/auth",
    driver: "better-auth",
    ...(passwordEnabled
      ? { emailAndPassword: { ...emailAndPassword, enabled: true } }
      : {}),
    ...(Object.keys(socialProviders).length > 0 ? { socialProviders } : {}),
    ...(plugins.length > 0 ? { plugins } : {}),
  };
}
