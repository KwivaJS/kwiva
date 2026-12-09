// Better Auth instance construction and Elysia mounting.
//
// This is the engine boundary: `better-auth` and `@better-auth/kysely-adapter`
// are imported only here (inside the owning `@kwiva/auth` package). The app's
// config is normalized into BA options; the database seam is `@kwiva/data`'s
// `getKysely()` so `@kwiva/data` remains the only SQL-writing package.

import { kyselyAdapter } from "@better-auth/kysely-adapter";
import { betterAuth, type BetterAuthOptions } from "better-auth";

import { readEnvRef } from "@kwiva/core";
import { getKysely } from "@kwiva/data";
import { getElysia, type AppServer } from "@kwiva/http";

import {
  normalizeAuthConfig,
  type AuthConfig,
  type NormalizedAuthConfig,
  type SocialProviderConfig,
} from "../config/auth-config";
import { buildPlugins, type BuiltPlugins } from "../plugins/build";
import type { BetterAuthDefinition } from "../provider/definition";
import { createSecondaryStorage } from "./secondary-storage";

/** The concrete Better Auth instance type. */
export type BetterAuthInstance = ReturnType<typeof betterAuth>;

const instances = new WeakMap<AuthConfig, BetterAuthInstance>();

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
  return "kwiva-local-development-secret";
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
  config: NormalizedAuthConfig
): BetterAuthOptions["session"] {
  const session = config.session;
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
  config: NormalizedAuthConfig
): BetterAuthOptions["rateLimit"] {
  const section = config.rateLimit;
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
  config: NormalizedAuthConfig
): BetterAuthOptions["advanced"] {
  const section = config.advanced;
  if (section === undefined) return undefined;
  return {
    ...(section.database !== undefined ? { database: section.database } : {}),
    ...(section.cookies !== undefined
      ? { cookies: section.cookies as never }
      : {}),
    ...(section.ipAddress !== undefined
      ? { ipAddress: section.ipAddress }
      : {}),
    ...(section.useSecureCookies !== undefined
      ? { useSecureCookies: section.useSecureCookies }
      : {}),
    ...(section.generateId !== undefined
      ? { generateId: section.generateId as never }
      : {}),
  };
}

/** Normalize the Kwiva section into Better Auth options. */
export function buildBetterAuthOptions(config: AuthConfig): {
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
    ...(normalized.baseURL !== undefined
      ? { baseURL: normalized.baseURL }
      : {}),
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
    ...(sessionOptions(normalized) !== undefined
      ? { session: sessionOptions(normalized) }
      : {}),
    ...(rateLimitOptions(normalized) !== undefined
      ? { rateLimit: rateLimitOptions(normalized) }
      : {}),
    ...(advancedOptions(normalized) !== undefined
      ? { advanced: advancedOptions(normalized) }
      : {}),
    ...(secondaryStorage !== undefined ? { secondaryStorage } : {}),
    ...(plugins.serverPlugins.length > 0
      ? { plugins: plugins.serverPlugins as never[] }
      : {}),
  };
  return { options, plugins };
}

/** Create (or reuse) the Better Auth instance for one config object. */
export function createBetterAuthInstance(
  config: AuthConfig
): BetterAuthInstance {
  const cached = instances.get(config);
  if (cached !== undefined) return cached;
  const { options } = buildBetterAuthOptions(config);
  const instance = betterAuth(options);
  instances.set(config, instance);
  return instance;
}

/** Resolve an instance from either a raw section or a provider definition. */
export function instanceFor(
  input: AuthConfig | BetterAuthDefinition
): BetterAuthInstance {
  const config = "options" in input ? input.options.config : input;
  return createBetterAuthInstance(config);
}

/** Mount a Better Auth handler onto a Kwiva AppServer. */
export function mountBetterAuth(
  server: AppServer,
  input: AuthConfig | BetterAuthDefinition
): BetterAuthInstance {
  const instance = instanceFor(input);
  const basePath =
    "options" in input ? input.basePath : (input.basePath ?? "/api/auth");
  getElysia(server).mount(basePath, instance.handler as never);
  return instance;
}
