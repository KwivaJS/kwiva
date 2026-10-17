// createAuthController — login/logout/register endpoints (M5, A2).
//
// The Fortify-style suite: `POST /auth/login`, `POST /auth/logout`,
// `POST /auth/register`. Pairs with `sessionController` (`GET /auth/session`
// … no — `GET /session`, owned separately). Options fall back to the `auth`
// config section (`src/config/auth.ts`, validated) where unset; the register
// endpoint requires `register.createUser` (config or option), else 501.
//
// Handlers return `Response` directly (the pipeline passes Responses
// through) so `Set-Cookie` headers ride on the JSON body.

import { KwivaError, type ConfigDefinition } from "@kwiva/core";
import { defineController, error, type Controller } from "@kwiva/http";

import {
  validateAuthConfig,
  type AuthConfig,
  type RegisterConfig,
} from "./auth-config";
import {
  attempt,
  clientIp,
  login,
  logout,
  type IdentityOptions,
} from "./login";
import { defaultRateLimiter, type RateLimiter } from "./rate-limit";
import { hashPassword, defaultSessionStore } from "./session";
import { requireAuth, type RequireAuthOptions } from "./require-auth";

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
}

function readSection(ctx: {
  context: { config: ConfigDefinition };
}): AuthConfig | undefined {
  const section = ctx.context.config.auth;
  if (section === undefined) return undefined;
  validateAuthConfig(section);
  return section;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonResponse(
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
const NO_USERS = {
  findById: () => null,
  findByEmail: () => null,
};

/**
 * Merge explicit options over the `auth` config section into identity
 * options. Throws when no session secret is available.
 */
function resolveIdentity(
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
    ip: clientIp(ctx.request),
  };
  return { identity, section };
}

/** Build the login/logout/register controller with explicit options. */
export function createAuthController(
  options: AuthControllerOptions = {}
): Controller {
  return defineController({
    routes: (api) => {
      api.post("/auth/login", {
        middleware: [],
        handler: async (ctx) => {
          const { identity } = resolveIdentity(ctx, options);
          const body = (isRecord(ctx.body) ? ctx.body : {}) as Record<
            string,
            unknown
          >;
          const email = body["email"];
          const password = body["password"];
          const remember = body["remember"];
          if (
            typeof email !== "string" ||
            typeof password !== "string" ||
            email === "" ||
            password === ""
          ) {
            return error("VALIDATION", "email and password are required", {
              email: ["required"],
              password: ["required"],
            });
          }
          const result = await attempt(
            {
              email,
              password,
              ...(remember === true ? { remember: true } : {}),
            },
            identity
          );
          if (!result.ok) {
            if (result.reason === "rate_limited") {
              return error(
                "RATE_LIMITED",
                "Too many login attempts — try again later"
              );
            }
            return error("UNAUTHORIZED", "Invalid credentials");
          }
          const cookies =
            result.rememberCookie === undefined
              ? [result.setCookie]
              : [result.setCookie, result.rememberCookie];
          return jsonResponse(
            { user: result.user, session: result.session },
            200,
            cookies
          );
        },
      });

      api.post("/auth/logout", {
        middleware: [requireAuth(options)],
        handler: async (ctx) => {
          const { identity } = resolveIdentity(ctx, options);
          const cookies = await logout(ctx.session?.id ?? "", identity);
          return jsonResponse({ ok: true }, 200, [
            cookies.setCookie,
            cookies.rememberCookie,
          ]);
        },
      });

      api.post("/auth/register", {
        middleware: [],
        handler: async (ctx) => {
          const { identity, section } = resolveIdentity(ctx, options);
          const register = options.register ?? section?.register;
          if (register === undefined) {
            return error(
              "INTERNAL",
              "Registration is not enabled — configure `auth.register.createUser`"
            );
          }
          const minPasswordLength = register.minPasswordLength ?? 8;
          const body = (isRecord(ctx.body) ? ctx.body : {}) as Record<
            string,
            unknown
          >;
          const email = body["email"];
          const password = body["password"];
          const fields: Record<string, unknown> = {};
          if (
            typeof email !== "string" ||
            email === "" ||
            !email.includes("@")
          ) {
            fields["email"] = ["must be a valid email address"];
          }
          if (
            typeof password !== "string" ||
            password.length < minPasswordLength
          ) {
            fields["password"] = [
              `must be at least ${String(minPasswordLength)} characters`,
            ];
          }
          if (Object.keys(fields).length > 0) {
            return error("VALIDATION", "Invalid registration", fields);
          }
          const user = await register.createUser({
            email: email as string,
            password: await hashPassword(password as string),
          });
          const loggedIn = await login(user, identity);
          return jsonResponse(
            { user: loggedIn.user, session: loggedIn.session },
            201,
            [loggedIn.setCookie]
          );
        },
      });
    },
  });
}
