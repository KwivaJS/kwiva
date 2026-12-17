// Better Auth instance construction and Elysia mounting.
//
// This is the engine boundary: `better-auth` and `@better-auth/kysely-adapter`
// are imported only here (inside the owning `@kwivajs/auth` package). The app's
// config is normalized into BA options; the database seam is `@kwivajs/data`'s
// `getKysely()` so `@kwivajs/data` remains the only SQL-writing package.

import { kyselyAdapter } from "@better-auth/kysely-adapter";
import { betterAuth, type BetterAuthOptions } from "better-auth";

import { readEnvRef } from "@kwivajs/core";
import { getKysely } from "@kwivajs/data";
import type { AppServer } from "@kwivajs/http";

import {
  normalizeAuthConfig,
  type AuthAdvancedConfig,
  type AuthConfig,
  type AuthCookieOptions,
  type AuthRateLimitConfig,
  type AuthSessionConfig,
  type NormalizedAuthConfig,
  type SocialProviderConfig,
} from "../config/auth-config";
import { buildPlugins, type BuiltPlugins } from "../plugins/build";
import type { BetterAuthDefinition } from "../provider/definition";
import { createSecondaryStorage } from "./secondary-storage";

/**
 * Kwiva-owned view of the auth engine instance. Engine types stay inside this
 * package: apps and other `@kwivajs/*` packages only see this seam.
 */
export interface AuthInstance {
  handler(request: Request): Promise<Response>;
  api: AuthInstanceApi;
}

/** The engine API surface Kwiva itself calls. */
export interface AuthInstanceApi {
  getSession(input: { headers: Headers }): Promise<unknown>;
}

const instances = new WeakMap<AuthConfig, AuthInstance>();

/** Resolve the auth secret, failing closed in production. */
export function resolveAuthSecret(config: AuthConfig): string {
  const fromEnv = readEnvRef(config.env ?? {}, "secret");
  const secret = fromEnv ?? process.env["BETTER_AUTH_SECRET"] ?? "";
  if (secret !== "") return secret;
  if (process.env["NODE_ENV"] === "production") {
    throw new Error(
      "Better Auth requires BETTER_AUTH_SECRET in production (auth.env.secret)"
    );
  }
  // Better Auth wants 32+ characters; this is a dev-only fallback.
  return "kwiva-local-development-only-secret-do-not-use-in-production";
}

function resolveSocialProviders(
  providers: Record<string, SocialProviderConfig> | undefined
): Record<string, unknown> | undefined {
  if (providers === undefined) return undefined;
  const resolved: Record<string, unknown> = {};
  for (const [name, provider] of Object.entries(providers)) {
    const { clientIdEnv, clientSecretEnv, ...rest } = provider;
    const clientId = process.env[clientIdEnv] ?? "";
    const clientSecret = process.env[clientSecretEnv] ?? "";
    resolved[name] = { ...rest, clientId, clientSecret };
  }
  return resolved;
}

function sessionOptions(
  session: AuthSessionConfig | undefined
): BetterAuthOptions["session"] {
  if (session === undefined) return undefined;
  return {
    ...(session.expiresIn !== undefined
      ? { expiresIn: session.expiresIn }
      : {}),
    ...(session.updateAge !== undefined
      ? { updateAge: session.updateAge }
      : {}),
    ...(session.freshAge !== undefined ? { freshAge: session.freshAge } : {}),
    ...(session.cookieCache !== undefined
      ? { cookieCache: session.cookieCache }
      : {}),
    ...(session.cookie !== undefined ? { cookie: session.cookie } : {}),
  };
}

function emailAndPasswordOptions(
  config: NormalizedAuthConfig
): BetterAuthOptions["emailAndPassword"] {
  const section = config.emailAndPassword;
  if (section === undefined) return undefined;
  return {
    enabled: section.enabled,
    ...(section.minPasswordLength !== undefined
      ? { minPasswordLength: section.minPasswordLength }
      : {}),
    ...(section.requireEmailVerification !== undefined
      ? { requireEmailVerification: section.requireEmailVerification }
      : {}),
    ...(section.autoSignIn !== undefined
      ? { autoSignIn: section.autoSignIn }
      : {}),
    ...(section.sendResetPassword !== undefined
      ? { sendResetPassword: section.sendResetPassword as never }
      : {}),
    ...(section.onExistingUserSignUp !== undefined
      ? { onExistingUserSignUp: section.onExistingUserSignUp as never }
      : {}),
  };
}

function emailVerificationOptions(
  config: NormalizedAuthConfig
): BetterAuthOptions["emailVerification"] {
  const section = config.emailVerification;
  if (section === undefined) return undefined;
  return {
    ...(section.sendVerificationEmail !== undefined
      ? { sendVerificationEmail: section.sendVerificationEmail as never }
      : {}),
    ...(section.autoSignInAfterVerification !== undefined
      ? { autoSignInAfterVerification: section.autoSignInAfterVerification }
      : {}),
    ...(section.sendOnSignUp !== undefined
      ? { sendOnSignUp: section.sendOnSignUp }
      : {}),
  };
}

function rateLimitOptions(
  section: AuthRateLimitConfig | undefined
): BetterAuthOptions["rateLimit"] {
  if (section === undefined) return undefined;
  return {
    ...(section.enabled !== undefined ? { enabled: section.enabled } : {}),
    ...(section.window !== undefined ? { window: section.window } : {}),
    ...(section.max !== undefined ? { max: section.max } : {}),
    ...(section.storage !== undefined ? { storage: section.storage } : {}),
    ...(section.customRules !== undefined
      ? { customRules: section.customRules as never }
      : {}),
  };
}

function advancedOptions(
  section: AuthAdvancedConfig | undefined,
  cookie: AuthCookieOptions | undefined
): BetterAuthOptions["advanced"] {
  const cookieAttributes =
    cookie === undefined
      ? undefined
      : {
          ...(cookie.httpOnly !== undefined
            ? { httpOnly: cookie.httpOnly }
            : {}),
          ...(cookie.secure !== undefined ? { secure: cookie.secure } : {}),
          ...(cookie.sameSite !== undefined
            ? { sameSite: cookie.sameSite }
            : {}),
          ...(cookie.path !== undefined ? { path: cookie.path } : {}),
          ...(cookie.domain !== undefined ? { domain: cookie.domain } : {}),
        };
  const derivedCookies =
    cookie?.name === undefined
      ? undefined
      : { session_token: { name: cookie.name } };
  const cookies =
    section?.cookies !== undefined ? section.cookies : derivedCookies;
  const defaultCookieAttributes =
    cookieAttributes !== undefined && Object.keys(cookieAttributes).length > 0
      ? cookieAttributes
      : undefined;
  if (
    section === undefined &&
    cookies === undefined &&
    defaultCookieAttributes === undefined
  ) {
    return undefined;
  }
  return {
    ...(section?.database !== undefined ? { database: section.database } : {}),
    ...(cookies !== undefined ? { cookies: cookies as never } : {}),
    ...(defaultCookieAttributes !== undefined
      ? { defaultCookieAttributes: defaultCookieAttributes as never }
      : {}),
    ...(section?.ipAddress !== undefined
      ? { ipAddress: section.ipAddress }
      : {}),
    ...(section?.useSecureCookies !== undefined
      ? { useSecureCookies: section.useSecureCookies }
      : {}),
    ...(section?.generateId !== undefined
      ? { generateId: section.generateId as never }
      : {}),
  };
}

/** Normalize the Kwiva section into engine options (internal to the seam). */
function buildBetterAuthOptions(config: AuthConfig): {
  options: BetterAuthOptions;
  plugins: BuiltPlugins;
} {
  const normalized = normalizeAuthConfig(config);
  const plugins = buildPlugins(normalized.plugins);
  const socialProviders = resolveSocialProviders(normalized.socialProviders);
  const secondaryStorage = createSecondaryStorage(normalized.secondaryStorage);
  const options: BetterAuthOptions = {
    appName: normalized.appName,
    basePath: normalized.basePath,
    secret: resolveAuthSecret(config),
    database: kyselyAdapter(getKysely(), { type: "postgres" }),
    ...(normalized.trustedOrigins !== undefined
      ? { trustedOrigins: [...normalized.trustedOrigins] }
      : {}),
    ...(emailAndPasswordOptions(normalized) !== undefined
      ? { emailAndPassword: emailAndPasswordOptions(normalized) }
      : {}),
    ...(socialProviders !== undefined
      ? { socialProviders: socialProviders as never }
      : {}),
    ...(emailVerificationOptions(normalized) !== undefined
      ? { emailVerification: emailVerificationOptions(normalized) }
      : {}),
    ...(sessionOptions(normalized.session) !== undefined
      ? { session: sessionOptions(normalized.session) }
      : {}),
    ...(rateLimitOptions(normalized.rateLimit) !== undefined
      ? { rateLimit: rateLimitOptions(normalized.rateLimit) }
      : {}),
    ...(advancedOptions(normalized.advanced, normalized.session.cookie) !==
    undefined
      ? {
          advanced: advancedOptions(
            normalized.advanced,
            normalized.session.cookie
          ),
        }
      : {}),
    ...(secondaryStorage !== undefined ? { secondaryStorage } : {}),
    ...(plugins.serverPlugins.length > 0
      ? { plugins: plugins.serverPlugins as never[] }
      : {}),
  };
  return { options, plugins };
}

/** Create (or reuse) the auth engine instance for one config object. */
export function createBetterAuthInstance(config: AuthConfig): AuthInstance {
  const cached = instances.get(config);
  if (cached !== undefined) return cached;
  const { options } = buildBetterAuthOptions(config);
  const instance: AuthInstance = betterAuth(options);
  instances.set(config, instance);
  return instance;
}

/** Resolve an instance from either a raw section or a provider definition. */
export function instanceFor(
  input: AuthConfig | BetterAuthDefinition
): AuthInstance {
  const config = "options" in input ? input.options.config : input;
  return createBetterAuthInstance(config);
}

/** Mount the auth engine handler onto a Kwiva AppServer. */
export function mountBetterAuth(
  server: AppServer,
  input: AuthConfig | BetterAuthDefinition,
  provided?: AuthInstance
): AuthInstance {
  const instance = provided ?? instanceFor(input);
  const basePath =
    "options" in input ? input.basePath : (input.basePath ?? "/api/auth");
  const prefix = basePath.replace(/\/+$/, "");
  const handle = (request: Request): Promise<Response> =>
    instance.handler(request);
  // Raw prefix mount: the full URL (including basePath) reaches Better Auth,
  // no body parsing or Kwiva pipeline runs, and route precedence still lets
  // the longer static prefix win over a page catch-all.
  server.mountFetch(prefix, handle);
  return instance;
}
