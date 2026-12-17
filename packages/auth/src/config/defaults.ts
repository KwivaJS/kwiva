// Auth config defaults and normalization.
//
// `resolveAuthDefaults` is pure and documented: every default lives in one
// place. `normalizeAuthConfig` merges the app section with those defaults and
// folds provider descriptors into the engine-shaped fields.

import type { AuthConfig } from "./auth-config";
import { DEFAULT_AUTH_PAGES, type AuthPagesConfig } from "./pages";
import { normalizeProviders, type SocialProviderConfig } from "./providers";
import type {
  AuthAdvancedConfig,
  AuthCookieOptions,
  AuthRateLimitConfig,
  AuthSessionConfig,
  EmailPasswordConfig,
} from "./section";

/** Options for default resolution (tests pass `production` explicitly). */
export interface AuthDefaultsOptions {
  /** Override the `NODE_ENV` check. */
  production?: boolean;
}

/** Every default Kwiva applies to the auth section. */
export interface ResolvedAuthDefaults {
  appName: string;
  basePath: string;
  session: AuthSessionConfig;
  rateLimit: AuthRateLimitConfig;
  advanced: AuthAdvancedConfig;
  emailPassword: EmailPasswordConfig;
  pages: AuthPagesConfig;
}

/** Session defaults in seconds: 7 days, refresh daily, fresh for 1 day. */
const SESSION_DEFAULTS = {
  expiresIn: 7 * 24 * 60 * 60,
  updateAge: 24 * 60 * 60,
  freshAge: 24 * 60 * 60,
} as const;

/**
 * Sensible defaults per environment:
 * - `appName` "Kwiva", `basePath` "/api/auth";
 * - session 7d / refresh 1d / fresh 1d, httpOnly lax cookie, `secure` in
 *   production;
 * - rate limit on in production (10s / 100), off in development;
 * - engine database joins on; secure cookies mirroring the environment;
 * - email/password (when enabled) min length 8, auto sign-in on.
 */
export function resolveAuthDefaults(
  options: AuthDefaultsOptions = {}
): ResolvedAuthDefaults {
  const production =
    options.production ?? process.env["NODE_ENV"] === "production";
  return {
    appName: "Kwiva",
    basePath: "/api/auth",
    session: {
      ...SESSION_DEFAULTS,
      cookie: {
        httpOnly: true,
        path: "/",
        sameSite: "lax",
        secure: production,
      },
    },
    rateLimit: { enabled: production, window: 10, max: 100 },
    advanced: {
      database: { joins: true },
      useSecureCookies: production,
    },
    emailPassword: {
      enabled: false,
      minPasswordLength: 8,
      autoSignIn: true,
      requireEmailVerification: false,
    },
    pages: DEFAULT_AUTH_PAGES,
  };
}

/** The validated section plus every resolved default. */
export interface NormalizedAuthConfig extends AuthConfig {
  appName: string;
  basePath: string;
  session: AuthSessionConfig;
  rateLimit: AuthRateLimitConfig;
  advanced: AuthAdvancedConfig;
  emailAndPassword?: EmailPasswordConfig;
  socialProviders?: Record<string, SocialProviderConfig>;
  pages: AuthPagesConfig;
}

function mergeCookie(
  base: AuthCookieOptions | undefined,
  override: AuthCookieOptions | undefined
): AuthCookieOptions | undefined {
  if (base === undefined && override === undefined) return undefined;
  return { ...base, ...override };
}

/**
 * Apply defaults and fold the provider descriptors into the engine-shaped
 * fields. Validation stays in `validateAuthConfig`; this only normalizes.
 */
export function normalizeAuthConfig(
  section: AuthConfig,
  options: AuthDefaultsOptions = {}
): NormalizedAuthConfig {
  const defaults = resolveAuthDefaults(options);
  const providers = normalizeProviders(section.providers);
  const plugins = [...(section.plugins ?? []), ...providers.plugins];
  const session: AuthSessionConfig = {
    ...defaults.session,
    ...section.session,
    cookie: mergeCookie(defaults.session.cookie, section.session?.cookie),
    cookieCache: section.session?.cookieCache ?? defaults.session.cookieCache,
  };
  const rateLimit: AuthRateLimitConfig = {
    ...defaults.rateLimit,
    ...section.rateLimit,
  };
  const advanced: AuthAdvancedConfig = {
    ...defaults.advanced,
    ...section.advanced,
    database: {
      ...defaults.advanced.database,
      ...section.advanced?.database,
    },
  };
  const emailAndPassword =
    providers.emailAndPassword === undefined
      ? undefined
      : {
          ...defaults.emailPassword,
          ...providers.emailAndPassword,
          enabled: true,
        };
  const socialProviders = providers.socialProviders;
  return {
    ...section,
    appName: section.appName ?? defaults.appName,
    basePath: section.basePath ?? defaults.basePath,
    session,
    rateLimit,
    advanced,
    pages: section.pages ?? defaults.pages,
    ...(emailAndPassword !== undefined ? { emailAndPassword } : {}),
    ...(Object.keys(socialProviders).length > 0 ? { socialProviders } : {}),
    ...(plugins.length > 0 ? { plugins } : {}),
  };
}
