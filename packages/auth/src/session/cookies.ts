// Cookie resolution + `Set-Cookie` serialization for sessions (M5).
//
// Cookie value: `<sessionId>.<hmac>` (HMAC-SHA256 over the id, node:crypto —
// a platform builtin, no new engine). Middleware never auto-commits:
// `commitSession` and `destroySessionCookie` return `Set-Cookie` header
// strings for handlers to apply.

import type { AuthCookieOptions } from "../config/auth-config";
import type { SessionStore } from "./store";

export interface ResolvedSessionCookie {
  name: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax" | "strict" | "none";
  path: string;
  domain?: string;
}

export const DEFAULT_SESSION_COOKIE: ResolvedSessionCookie = {
  name: "kwiva_session",
  httpOnly: true,
  // Configurable: keep false for http dev, set true in production (HTTPS).
  secure: false,
  sameSite: "lax",
  path: "/",
};

/** Session lifetime default (seconds): 7 days. */
export const DEFAULT_SESSION_MAX_AGE: number = 60 * 60 * 24 * 7;

/** Remember-me cookie defaults (overrides via `rememberCookie`). */
export const DEFAULT_REMEMBER_COOKIE: ResolvedSessionCookie = {
  ...DEFAULT_SESSION_COOKIE,
  name: "kwiva_remember",
};

/** Remember-me session lifetime default (seconds): 365 days. */
export const DEFAULT_REMEMBER_MAX_AGE: number = 60 * 60 * 24 * 365;

/** Remember-me subsection of the session options. */
export interface RememberOptions {
  /** Honor/set remember cookies (default true — presence enables). */
  enabled?: boolean;
  /** Remember-me lifetime in seconds (default `DEFAULT_REMEMBER_MAX_AGE`). */
  maxAge?: number;
  cookie?: AuthCookieOptions;
}

/** Merge configured remember-cookie options over the framework defaults. */
export function resolveRememberCookie(
  cookie?: AuthCookieOptions
): ResolvedSessionCookie {
  return {
    name: cookie?.name ?? DEFAULT_REMEMBER_COOKIE.name,
    httpOnly: cookie?.httpOnly ?? DEFAULT_REMEMBER_COOKIE.httpOnly,
    secure: cookie?.secure ?? DEFAULT_REMEMBER_COOKIE.secure,
    sameSite: cookie?.sameSite ?? DEFAULT_REMEMBER_COOKIE.sameSite,
    path: cookie?.path ?? DEFAULT_REMEMBER_COOKIE.path,
    ...(cookie?.domain !== undefined ? { domain: cookie.domain } : {}),
  };
}

/** Merge configured cookie options over the framework defaults. */
export function resolveSessionCookie(
  cookie?: AuthCookieOptions
): ResolvedSessionCookie {
  return {
    name: cookie?.name ?? DEFAULT_SESSION_COOKIE.name,
    httpOnly: cookie?.httpOnly ?? DEFAULT_SESSION_COOKIE.httpOnly,
    secure: cookie?.secure ?? DEFAULT_SESSION_COOKIE.secure,
    sameSite: cookie?.sameSite ?? DEFAULT_SESSION_COOKIE.sameSite,
    path: cookie?.path ?? DEFAULT_SESSION_COOKIE.path,
    ...(cookie?.domain !== undefined ? { domain: cookie.domain } : {}),
  };
}

export interface SessionOptions {
  /** HMAC secret (or `AuthConfig.session.secret` from `src/config/auth.ts`). */
  secret: string;
  /** Session lifetime in seconds (default `DEFAULT_SESSION_MAX_AGE`). */
  maxAge?: number;
  cookie?: AuthCookieOptions;
  store: SessionStore;
  /** Clock seam (tests pin time; defaults to `Date.now`). */
  now?: () => number;
  /**
   * Create a remember-me session: long expiry (`rememberMaxAge`) flagged
   * `remember: true` on the record. Committed via `commitRememberCookie`.
   */
  remember?: boolean;
  /** Remember-me lifetime in seconds (default `DEFAULT_REMEMBER_MAX_AGE`). */
  rememberMaxAge?: number;
  rememberCookie?: AuthCookieOptions;
  /**
   * Honor the remember cookie in `getSession` (default true). Turn off to
   * invalidate outstanding remember-me sessions without touching the store.
   */
  honorRemember?: boolean;
}

const SAME_SITE: Record<ResolvedSessionCookie["sameSite"], string> = {
  lax: "Lax",
  strict: "Strict",
  none: "None",
};

export function setCookieHeader(
  name: string,
  value: string,
  cookie: ResolvedSessionCookie,
  maxAge: number
): string {
  const parts = [
    `${name}=${value}`,
    `Path=${cookie.path}`,
    `Max-Age=${maxAge}`,
    `SameSite=${SAME_SITE[cookie.sameSite]}`,
  ];
  if (cookie.httpOnly) parts.push("HttpOnly");
  if (cookie.secure) parts.push("Secure");
  if (cookie.domain !== undefined) parts.push(`Domain=${cookie.domain}`);
  return parts.join("; ");
}

export function rememberLifetime(options: SessionOptions): number {
  return options.rememberMaxAge ?? DEFAULT_REMEMBER_MAX_AGE;
}
