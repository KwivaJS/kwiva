// Auth config section — the `src/config/auth.ts` section type (ADR-0013).
//
// No `defineAuth` factory: auth is configuration, not a construct. The section
// is engine-backed; Better Auth stays sealed inside `@kwivajs/auth` and app code
// only sees the types and descriptors declared here.
//
// Shape: login methods live in `providers` (each owns its options), engine
// capabilities in `plugins`, and every other engine option is a typed section
// with documented defaults (`resolveAuthDefaults`).

import type { EnvRefs } from "@kwivajs/core";

import type { AuthAuthorizationConfig } from "./authorization";
import type { AuthPagesConfig } from "./pages";
import type { AuthPluginConfig } from "./plugins";
import type { AuthProviderDescriptor } from "./providers";
import type {
  AuthAccountConfig,
  AuthAdvancedConfig,
  AuthClientConfig,
  AuthHooksConfig,
  AuthRateLimitConfig,
  AuthSessionConfig,
  AuthTelemetryConfig,
  AuthTestConfig,
  AuthUserConfig,
  AuthVerificationConfig,
  EmailVerificationConfig,
  SecondaryStorageConfig,
} from "./section";

export * from "./section";
export * from "./pages";
export * from "./providers";
export * from "./plugins";
export * from "./authorization";
export { normalizeAuthConfig, resolveAuthDefaults } from "./defaults";
export type {
  AuthDefaultsOptions,
  NormalizedAuthConfig,
  ResolvedAuthDefaults,
} from "./defaults";

/**
 * `src/config/auth.ts`: the engine-backed auth section.
 *
 * `providers` is the single place a login method is configured; `plugins`
 * stays for capabilities (admin/organization ACL, 2FA, billing).
 */
export interface AuthConfig {
  /** App name shown by the engine. */
  appName?: string;
  /** Mount path for the auth handler. Default `/api/auth`. */
  basePath?: string;
  /** Env var names for secrets and provider credentials. */
  env?: EnvRefs;
  /** Login methods, each carrying its own options. */
  providers?: AuthProviderDescriptor[];
  /** Capabilities (admin, organization, 2FA, billing, test utils). */
  plugins?: AuthPluginConfig[];
  /** Email verification sender and sign-up behavior. */
  emailVerification?: EmailVerificationConfig;
  /** Session lifetimes, cookie cache and cookie attributes (seconds). */
  session?: AuthSessionConfig;
  /** Sessions, rate limits and verification outside the main database. */
  secondaryStorage?: SecondaryStorageConfig;
  /** Engine rate limits (window in seconds). */
  rateLimit?: AuthRateLimitConfig;
  /** Allowed origins for CSRF/origin checks. */
  trustedOrigins?: string[];
  /** Database ids/joins, cookies, IP handling, background tasks. */
  advanced?: AuthAdvancedConfig;
  /** Ability map, roles and admin/organization settings. */
  authorization?: AuthAuthorizationConfig;
  /** Browser client options. */
  client?: AuthClientConfig;
  /** Auth page set, paths and redirects (presentation lives in ui-kit). */
  pages?: AuthPagesConfig;
  /** Engine hooks, telemetry and passthroughs. */
  hooks?: AuthHooksConfig;
  telemetry?: AuthTelemetryConfig;
  disabledPaths?: string[];
  experimental?: Record<string, unknown>;
  onAPIError?: unknown;
  logger?: unknown;
  /** User/account/verification model settings. */
  user?: AuthUserConfig;
  account?: AuthAccountConfig;
  verification?: AuthVerificationConfig;
  /** Test-only switches, rejected in production. */
  test?: AuthTestConfig;
}
