// Shared controller helpers for the auth endpoints (M5, A2).
//
// `createAuthController`'s login/logout/register routes all resolve identity
// options from explicit options + the `auth` config section, read the JSON
// body, and serialize JSON + `Set-Cookie` responses. That shared glue lives
// here; the routes live under `routes/`.

import { isRecord, KwivaError, type ConfigDefinition } from "@kwiva/core";

import {
  validateAuthConfig,
  type AuthConfig,
  type RegisterConfig,
} from "../config/auth-config";
import {
  clientIp,
  defaultRateLimiter,
  type IdentityOptions,
  type RateLimiter,
} from "../login";
import type { RequireAuthOptions } from "../middleware/require-auth";
import { defaultSessionStore } from "../session";

/** Options for `createAuthController` (config section fills the gaps). */
export interface AuthControllerOptions extends RequireAuthOptions {
  register?: RegisterConfig;
  limiter?: RateLimiter;
  loginRateLimit?: IdentityOptions["loginRateLimit"];
  verify?: IdentityOptions["verify"];
  resolveUser?: IdentityOptions["resolveUser"];
  rememberMaxAge?: number;
  rememberCookie?: IdentityOptions["rememberCookie"];
  honorRemember?: boolean;
  /** Overrides `auth.trustProxy` for rate-limit client identity. */
  trustProxy?: AuthConfig["trustProxy"];
}

export function readSection(ctx: {
  context: { config: ConfigDefinition };
}): AuthConfig | undefined {
  const section = ctx.context.config.auth;
  if (section === undefined) return undefined;
  validateAuthConfig(section);
  return section;
}

export { isRecord };

export function jsonResponse(
  body: unknown,
  status: number,
  cookies: string[]
): Response {
  const headers: Array<[string, string]> = [
    ["content-type", "application/json"],
  ];
  for (const cookie of cookies) headers.push(["set-cookie", cookie]);
  return new Response(JSON.stringify(body), { status, headers });
}

/** Fallback store that never resolves a user (explicit `users` wins). */
export const NO_USERS = {
  findById: () => null,
  findByEmail: () => null,
};

/**
 * Merge explicit options over the `auth` config section into identity
 * options. Throws when no session secret is available.
 */
export function resolveIdentity(
  ctx: { context: { config: ConfigDefinition }; request: Request },
  options: AuthControllerOptions
): { identity: IdentityOptions; section: AuthConfig | undefined } {
  const section = readSection(ctx);
  const secret = options.secret ?? section?.session.secret ?? "";
  if (secret === "") {
    throw new KwivaError(
      "INTERNAL",
      "auth: no session secret — pass `secret` or configure `src/config/auth.ts`"
    );
  }
  const maxAge = options.maxAge ?? section?.session.maxAge;
  const cookie = options.cookie ?? section?.session.cookie;
  const rememberMaxAge = options.rememberMaxAge ?? section?.remember?.maxAge;
  const rememberCookie = options.rememberCookie ?? section?.remember?.cookie;
  const loginRateLimit =
    options.loginRateLimit ?? section?.rateLimit?.login ?? null;
  const identity: IdentityOptions = {
    secret,
    store: options.store ?? defaultSessionStore(),
    users: options.users ?? NO_USERS,
    ...(maxAge !== undefined ? { maxAge } : {}),
    ...(cookie !== undefined ? { cookie } : {}),
    providers: section?.providers,
    ...(options.verify !== undefined ? { verify: options.verify } : {}),
    ...(options.resolveUser !== undefined
      ? { resolveUser: options.resolveUser }
      : {}),
    ...(rememberMaxAge !== undefined ? { rememberMaxAge } : {}),
    ...(rememberCookie !== undefined ? { rememberCookie } : {}),
    limiter: options.limiter ?? defaultRateLimiter(),
    loginRateLimit,
    ip: clientIp(ctx.request, options.trustProxy ?? section?.trustProxy),
  };
  return { identity, section };
}
