// Identity flows — credential verification, login, logout (M5, A2).
//
// `attempt({ email, password })` is the Fortify-style login orchestration:
// rate-limit → resolve user → verify credential → rotate/create session.
// `login` skips verification (post-register, OAuth); `logout` destroys the
// record and returns both clear-cookie headers. Results are data (not
// throws) so controllers map them to 401/429 responses.
//
// Password convention: the user record carries the scrypt hash in its
// `password` field (`hashPassword`); a provider `verify` hook overrides the
// default verifier, and a provider `resolveUser` hook overrides the store
// lookup.

import type { Session, User } from "@kwiva/core";

import type {
  AuthProviderConfig,
  AuthProviderHooks,
} from "../config/auth-config";
import {
  createSession,
  destroyRememberCookie,
  destroySession,
  destroySessionCookie,
  rotateSession,
  verifyPassword,
  type SessionOptions,
  type SessionStore,
  type UserStore,
} from "../session";
import { buildSuccess } from "./build-success";
import {
  defaultRateLimiter,
  type RateLimiter,
  type RateLimitWindow,
} from "./rate-limit";

/** Presented credentials. */
export interface AttemptCredentials {
  email: string;
  password: string;
  remember?: boolean;
}

/** Options for `attempt` / `login`. */
export interface IdentityOptions {
  secret: SessionOptions["secret"];
  maxAge?: number;
  cookie?: SessionOptions["cookie"];
  store: SessionStore;
  users: UserStore;
  now?: () => number;
  /** Provider descriptors (first `emailPassword` entry supplies hooks). */
  providers?: AuthProviderConfig[];
  /** Override the credential verifier (default scrypt `verifyPassword`). */
  verify?: AuthProviderHooks["verify"];
  /** Override user resolution (default `users.findByEmail`). */
  resolveUser?: AuthProviderHooks["resolveUser"];
  rememberMaxAge?: number;
  rememberCookie?: SessionOptions["rememberCookie"];
  honorRemember?: boolean;
  /** Rate limiter (default shared in-process limiter). */
  limiter?: RateLimiter;
  /** Login window (default 5 attempts / 60s). `null` disables limiting. */
  loginRateLimit?: RateLimitWindow | null;
  /** Client identity for the rate-limit key (IP or fingerprint). */
  ip?: string;
}

/** Successful attempt: identity + the cookies the controller must set. */
export interface AttemptSuccess {
  ok: true;
  user: User;
  session: Session;
  /** `Set-Cookie` for the session cookie. */
  setCookie: string;
  /** `Set-Cookie` for the remember cookie (remember-me only). */
  rememberCookie?: string;
}

/** Failed attempt: reason the controller maps to 401 / 429. */
export interface AttemptFailure {
  ok: false;
  reason: "invalid" | "rate_limited";
  /** Epoch ms when the window resets (rate-limited only). */
  resetAt?: number;
}

export type AttemptResult = AttemptSuccess | AttemptFailure;

/** Default login window: 5 attempts per 60 seconds per IP+email. */
export const DEFAULT_LOGIN_RATE_LIMIT: RateLimitWindow = {
  max: 5,
  windowMs: 60_000,
};

function emailProvider(
  providers: AuthProviderConfig[] | undefined
): AuthProviderConfig | undefined {
  return providers?.find((provider) => provider.kind === "emailPassword");
}

function sessionOptions(
  options: IdentityOptions,
  remember: boolean
): SessionOptions {
  return {
    secret: options.secret,
    ...(options.maxAge !== undefined ? { maxAge: options.maxAge } : {}),
    ...(options.cookie !== undefined ? { cookie: options.cookie } : {}),
    store: options.store,
    ...(options.now !== undefined ? { now: options.now } : {}),
    remember,
    ...(options.rememberMaxAge !== undefined
      ? { rememberMaxAge: options.rememberMaxAge }
      : {}),
    ...(options.rememberCookie !== undefined
      ? { rememberCookie: options.rememberCookie }
      : {}),
    ...(options.honorRemember !== undefined
      ? { honorRemember: options.honorRemember }
      : {}),
  };
}

/**
 * Verify credentials and establish a session. Never reveals whether the
 * email or the password was wrong (uniform `invalid` reason).
 */
export async function attempt(
  credentials: AttemptCredentials,
  options: IdentityOptions
): Promise<AttemptResult> {
  const limiter = options.limiter ?? defaultRateLimiter();
  const window = options.loginRateLimit ?? DEFAULT_LOGIN_RATE_LIMIT;
  let limitKey: string | undefined;
  if (options.loginRateLimit !== null) {
    limitKey = `login:${options.ip ?? "unknown"}:${credentials.email}`;
    const verdict = limiter.check(limitKey, window);
    if (!verdict.ok) {
      return { ok: false, reason: "rate_limited", resetAt: verdict.resetAt };
    }
  }
  const provider = emailProvider(options.providers);
  const resolveUser =
    options.resolveUser ??
    provider?.resolveUser ??
    ((identifier: string) => options.users.findByEmail(identifier));
  const verify = options.verify ?? provider?.verify ?? verifyPassword;
  const user = await resolveUser(credentials.email);
  const stored = (user as Record<string, unknown> | null)?.["password"];
  const valid =
    user !== null &&
    typeof stored === "string" &&
    (await verify(credentials.password, stored));
  if (!valid) return { ok: false, reason: "invalid" };
  // A correct credential pair clears the window (Laravel's
  // `RateLimiter::clear` after login): repeated successful logins must not
  // lock the account out.
  if (limitKey !== undefined) limiter.reset(limitKey);
  const resolved = user as User;
  const remember = credentials.remember === true;
  const session = await createSession(
    resolved,
    sessionOptions(options, remember)
  );
  return buildSuccess(
    resolved,
    session,
    sessionOptions(options, remember),
    remember
  );
}

/**
 * Establish a session for an already-verified user (post-register, OAuth):
 * rotates when a previous session id is given (fixation protection).
 */
export async function login(
  user: User,
  options: IdentityOptions & { remember?: boolean; previousSessionId?: string }
): Promise<AttemptSuccess> {
  const remember = options.remember === true;
  const sessionOpts = sessionOptions(options, remember);
  let session: Session;
  if (options.previousSessionId !== undefined) {
    const rotated = await rotateSession(options.previousSessionId, sessionOpts);
    session = rotated ?? (await createSession(user, sessionOpts));
  } else {
    session = await createSession(user, sessionOpts);
  }
  return buildSuccess(user, session, sessionOpts, remember);
}

/** Cookies a controller must clear on logout. */
export interface LogoutCookies {
  setCookie: string;
  rememberCookie: string;
}

/** Destroy a session record; returns both clear-cookie headers. */
export async function logout(
  sessionId: string,
  options: SessionOptions
): Promise<LogoutCookies> {
  await destroySession(sessionId, options);
  return {
    setCookie: destroySessionCookie(options.cookie),
    rememberCookie: destroyRememberCookie(options.rememberCookie),
  };
}

/** Proxy-header trust policy for `clientIp` (see `AuthConfig.trustProxy`). */
export type TrustProxy = boolean | number;

/**
 * Client identity for rate-limit keys. Proxy headers are client-controlled,
 * so they are ignored unless `trustProxy` opts in. `true` uses the left-most
 * `X-Forwarded-For` entry (or `X-Real-Ip`); a number of trusted hops selects
 * the address that many entries from the right. Without opt-in every request
 * shares the `"unknown"` key — an attacker cannot rotate it to evade lockout.
 */
export function clientIp(
  request: Request,
  trustProxy: TrustProxy = false
): string {
  if (!trustProxy) return "unknown";
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded !== null && forwarded !== "") {
    const hops = forwarded
      .split(",")
      .map((hop) => hop.trim())
      .filter((hop) => hop !== "");
    if (hops.length > 0) {
      const index =
        typeof trustProxy === "number"
          ? Math.max(0, hops.length - trustProxy)
          : 0;
      return hops[index] ?? "unknown";
    }
  }
  const real = request.headers.get("x-real-ip");
  if (real !== null && real !== "") return real.trim();
  return "unknown";
}
