// Auth config section — the `src/config/auth.ts` section type (ADR-0013, M5).
//
// No `defineAuth` factory: auth is configuration, not a construct —
// `defineConfig({ providers, session })` in `src/config/auth.ts` passes this
// shape through, and `loadConfig` validates it via `validateAuthConfig`
// (hand-written: valibot stays sealed to core/http/client per the engine seal).
// `oauth()` entries are descriptors only; OAuth flows land in M8.

import { checkEnvRefs, type EnvRefs, isRecord, type User } from "@kwiva/core";

/** Resolve a user by stable identifier (id or email). */
export type ResolveUser = (
  identifier: string
) => Promise<User | null> | User | null;

/** Verify a presented credential against its stored secret. */
export type VerifyCredential = (
  presented: string,
  stored: string
) => Promise<boolean> | boolean;

/** Per-provider hooks carried on every provider descriptor. */
export interface AuthProviderHooks {
  resolveUser?: ResolveUser;
  verify?: VerifyCredential;
}

export interface EmailPasswordProviderConfig extends AuthProviderHooks {
  kind: "emailPassword";
}

export interface MagicLinkProviderConfig extends AuthProviderHooks {
  kind: "magicLink";
}

export interface OAuthProviderConfig extends AuthProviderHooks {
  kind: "oauth";
  /** Connector name (`"github"`, `"google"`, …). Flows deferred to M8. */
  provider: string;
}

export type AuthProviderConfig =
  EmailPasswordProviderConfig | MagicLinkProviderConfig | OAuthProviderConfig;

/** `emailPassword()` — config descriptor for password identity. */
export function emailPassword(
  hooks?: AuthProviderHooks
): EmailPasswordProviderConfig {
  return { kind: "emailPassword", ...hooks };
}

/** `magicLink()` — config descriptor for email-link identity. */
export function magicLink(hooks?: AuthProviderHooks): MagicLinkProviderConfig {
  return { kind: "magicLink", ...hooks };
}

/**
 * `oauth(provider)` — config descriptor only. The OAuth flow (redirect,
 * callback, token exchange) is deferred to M8.
 */
export function oauth(
  provider: string,
  hooks?: AuthProviderHooks
): OAuthProviderConfig {
  return { kind: "oauth", provider, ...hooks };
}

export interface AuthCookieOptions {
  name?: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none";
  path?: string;
  domain?: string;
}

export interface AuthSessionConfig {
  /** HMAC secret signing session cookies (32+ random chars in production). */
  secret: string;
  /** Session lifetime in seconds. */
  maxAge: number;
  cookie?: AuthCookieOptions;
}

/** Config-selected identity adapter. Provider factories are internal. */
export type AuthDriver = "core" | "better-auth";

/** The `src/config/auth.ts` section: providers + session mechanics. */
export interface AuthConfig {
  /** Built-in session auth or the Better Auth provider adapter. */
  driver?: AuthDriver;
  /** Env var names for adapter credentials; config never stores secrets. */
  env?: EnvRefs;
  providers: AuthProviderConfig[];
  session: AuthSessionConfig;
  /**
   * Registration: presence enables `POST /auth/register`. The app supplies
   * persistence (the data-model adapter lands in M8); the framework hashes
   * the password, creates the user, and logs them in.
   */
  register?: RegisterConfig;
  /** Remember-me: presence enables long-lived sessions (default 365 days). */
  remember?: RememberConfig;
  /** Rate limits: presence overrides the login window (default 5 / 60s). */
  rateLimit?: RateLimitConfig;
  /**
   * Whether forwarded client-IP headers may supply the login rate-limit key.
   * Defaults to `false`: proxy headers are client-controlled, so trusting them
   * without a known proxy in front lets an attacker rotate the key and bypass
   * lockout. `true` trusts the left-most `X-Forwarded-For` entry (or
   * `X-Real-Ip`); a number trusts that many proxy hops and selects the address
   * to their left. With `false` every request shares the `"unknown"` key.
   */
  trustProxy?: boolean | number;
}

/** Input handed to the app's `createUser` hook (password already hashed). */
export interface RegisterInput {
  email: string;
  /** Scrypt hash (`hashPassword`) — store verbatim in `user.password`. */
  password: string;
}

/** Registration subsection. */
export interface RegisterConfig {
  /** Persist the user; throw `KwivaError("CONFLICT", …)` when taken. */
  createUser: (input: RegisterInput) => Promise<User> | User;
  /** Minimum password length (default 8). */
  minPasswordLength?: number;
}

/** Remember-me subsection. */
export interface RememberConfig {
  /** Remember-me lifetime in seconds (default 365 days). */
  maxAge?: number;
  cookie?: AuthCookieOptions;
}

/** Rate-limit subsection. */
export interface RateLimitConfig {
  login?: { max: number; windowMs: number };
}

function fail(path: string, expected: string, actual: unknown): never {
  throw new TypeError(
    `invalid auth config: ${path} must be ${expected}, got ${String(actual)}`
  );
}

function checkProvider(
  provider: unknown,
  index: number
): asserts provider is AuthProviderConfig {
  const path = `providers[${index}]`;
  if (!isRecord(provider)) fail(path, "a provider descriptor object", provider);
  if (
    provider.kind !== "emailPassword" &&
    provider.kind !== "magicLink" &&
    provider.kind !== "oauth"
  ) {
    fail(
      `${path}.kind`,
      'one of "emailPassword" | "magicLink" | "oauth"',
      provider.kind
    );
  }
  if (provider.kind === "oauth") {
    if (typeof provider.provider !== "string" || provider.provider === "") {
      fail(`${path}.provider`, "a non-empty provider name", provider.provider);
    }
  }
  if (
    provider.resolveUser !== undefined &&
    typeof provider.resolveUser !== "function"
  ) {
    fail(`${path}.resolveUser`, "a function", provider.resolveUser);
  }
  if (provider.verify !== undefined && typeof provider.verify !== "function") {
    fail(`${path}.verify`, "a function", provider.verify);
  }
}

function checkCookie(cookie: unknown, path = "session.cookie"): void {
  if (cookie === undefined) return;
  if (!isRecord(cookie)) fail(path, "an object", cookie);
  if (cookie.name !== undefined && typeof cookie.name !== "string") {
    fail(`${path}.name`, "a string", cookie.name);
  }
  if (cookie.httpOnly !== undefined && typeof cookie.httpOnly !== "boolean") {
    fail(`${path}.httpOnly`, "a boolean", cookie.httpOnly);
  }
  if (cookie.secure !== undefined && typeof cookie.secure !== "boolean") {
    fail(`${path}.secure`, "a boolean", cookie.secure);
  }
  if (
    cookie.sameSite !== undefined &&
    cookie.sameSite !== "lax" &&
    cookie.sameSite !== "strict" &&
    cookie.sameSite !== "none"
  ) {
    fail(
      `${path}.sameSite`,
      'one of "lax" | "strict" | "none"',
      cookie.sameSite
    );
  }
  if (cookie.path !== undefined && typeof cookie.path !== "string") {
    fail(`${path}.path`, "a string", cookie.path);
  }
  if (cookie.domain !== undefined && typeof cookie.domain !== "string") {
    fail(`${path}.domain`, "a string", cookie.domain);
  }
}

/**
 * Validate an `auth` config section (wired into `loadConfig` as the section
 * validator for `src/config/auth.ts`). Throws `TypeError` on any shape
 * violation; narrows to `AuthConfig` on success.
 */
export function validateAuthConfig(
  section: unknown
): asserts section is AuthConfig {
  if (!isRecord(section)) fail("auth", "an object", section);
  if (
    section.driver !== undefined &&
    section.driver !== "core" &&
    section.driver !== "better-auth"
  ) {
    fail("auth.driver", '"core" | "better-auth"', section.driver);
  }
  checkEnvRefs(section.env, "auth.env");
  if (!Array.isArray(section.providers)) {
    fail("providers", "an array", section.providers);
  }
  section.providers.forEach(checkProvider);
  if (!isRecord(section.session)) fail("session", "an object", section.session);
  if (
    typeof section.session.secret !== "string" ||
    section.session.secret === ""
  ) {
    fail("session.secret", "a non-empty string", section.session.secret);
  }
  if (
    typeof section.session.maxAge !== "number" ||
    !Number.isFinite(section.session.maxAge) ||
    section.session.maxAge <= 0
  ) {
    fail(
      "session.maxAge",
      "a positive number of seconds",
      section.session.maxAge
    );
  }
  checkCookie(section.session.cookie);
  checkRegister(section.register);
  checkRemember(section.remember);
  checkRateLimit(section.rateLimit);
  checkTrustProxy(section.trustProxy);
}

function checkTrustProxy(trustProxy: unknown): void {
  if (trustProxy === undefined) return;
  if (typeof trustProxy === "boolean") return;
  if (Number.isInteger(trustProxy) && (trustProxy as number) >= 0) return;
  fail("trustProxy", "a boolean or non-negative integer", trustProxy);
}

function checkRegister(register: unknown): void {
  if (register === undefined) return;
  if (!isRecord(register)) fail("register", "an object", register);
  if (typeof register.createUser !== "function") {
    fail("register.createUser", "a function", register.createUser);
  }
  if (
    register.minPasswordLength !== undefined &&
    (!Number.isInteger(register.minPasswordLength) ||
      (register.minPasswordLength as number) < 1)
  ) {
    fail(
      "register.minPasswordLength",
      "an integer >= 1",
      register.minPasswordLength
    );
  }
}

function checkRemember(remember: unknown): void {
  if (remember === undefined) return;
  if (!isRecord(remember)) fail("remember", "an object", remember);
  if (
    remember.maxAge !== undefined &&
    (typeof remember.maxAge !== "number" ||
      !Number.isFinite(remember.maxAge) ||
      (remember.maxAge as number) <= 0)
  ) {
    fail("remember.maxAge", "a positive number of seconds", remember.maxAge);
  }
  if (remember.cookie !== undefined) {
    checkCookie(remember.cookie, "remember.cookie");
  }
}

function checkRateLimit(rateLimit: unknown): void {
  if (rateLimit === undefined) return;
  if (!isRecord(rateLimit)) fail("rateLimit", "an object", rateLimit);
  if (rateLimit.login !== undefined) {
    if (!isRecord(rateLimit.login)) {
      fail("rateLimit.login", "an object", rateLimit.login);
    }
    const login = rateLimit.login;
    if (!Number.isInteger(login.max) || (login.max as number) < 1) {
      fail("rateLimit.login.max", "an integer >= 1", login.max);
    }
    if (
      typeof login.windowMs !== "number" ||
      !Number.isFinite(login.windowMs) ||
      (login.windowMs as number) <= 0
    ) {
      fail("rateLimit.login.windowMs", "a positive number", login.windowMs);
    }
  }
}
