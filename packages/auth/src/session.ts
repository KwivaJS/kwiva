// Session mechanics — signed httpOnly cookies + pluggable store (M5).
//
// Cookie value: `<sessionId>.<hmac>` (HMAC-SHA256 over the id, node:crypto —
// a platform builtin, no new engine). Passwords hash with scrypt
// (node:crypto; NOT `Bun.password` — the `bun` engine is data-owned per the
// engine seal). Middleware never auto-commits: `commitSession` and
// `destroySessionCookie` return `Set-Cookie` header strings for handlers to
// apply. OAuth flows and the data-model user adapter land in M8; until then
// `UserStore` (+ memory default) is the seam.

import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

import type { Session, User } from "@kwiva/core";
import { parseCookies } from "@kwiva/http";

import type { AuthCookieOptions } from "./auth-config";

/** Pluggable session persistence (memory default; redis-style later). */
export interface SessionStore {
  get(sessionId: string): Promise<Session | null> | Session | null;
  set(session: Session): Promise<void> | void;
  delete(sessionId: string): Promise<void> | void;
}

/** In-process session store (single-process dev/test default). */
export function createMemorySessionStore(): SessionStore {
  const sessions = new Map<string, Session>();
  return {
    get: (sessionId: string): Session | null => sessions.get(sessionId) ?? null,
    set: (session: Session): void => {
      sessions.set(session.id, { ...session });
    },
    delete: (sessionId: string): void => {
      sessions.delete(sessionId);
    },
  };
}

/**
 * User resolution seam (the data-model adapter lands in M8).
 * `findByEmail` backs credential providers; `findById` backs `requireAuth`.
 */
export interface UserStore {
  findById(id: string): Promise<User | null> | User | null;
  findByEmail(email: string): Promise<User | null> | User | null;
}

/** In-memory `UserStore` over a fixed list (dev/test default). */
export function createMemoryUserStore(initial: User[] = []): UserStore {
  const byId = new Map<string, User>(initial.map((user) => [user.id, user]));
  return {
    findById: (id: string): User | null => byId.get(id) ?? null,
    findByEmail: (email: string): User | null => {
      for (const user of byId.values()) {
        if (user.email === email) return user;
      }
      return null;
    },
  };
}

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

// ---------------------------------------------------------------------------
// Remember-me (long-lived sessions under a separate cookie name)
// ---------------------------------------------------------------------------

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

function clock(options: SessionOptions): number {
  return (options.now ?? Date.now)();
}

function lifetime(options: SessionOptions): number {
  return options.maxAge ?? DEFAULT_SESSION_MAX_AGE;
}

function signSessionId(sessionId: string, secret: string): string {
  return createHmac("sha256", secret).update(sessionId, "utf8").digest("hex");
}

function serializeSessionValue(sessionId: string, secret: string): string {
  return `${sessionId}.${signSessionId(sessionId, secret)}`;
}

/** Verify a cookie value; returns the session id or null (tampered). */
function parseSessionValue(value: string, secret: string): string | null {
  const dot = value.lastIndexOf(".");
  if (dot === -1) return null;
  const sessionId = value.slice(0, dot);
  const signature = value.slice(dot + 1);
  if (sessionId === "" || signature === "") return null;
  const expected = signSessionId(sessionId, secret);
  const actual = Buffer.from(signature, "utf8");
  const wanted = Buffer.from(expected, "utf8");
  if (actual.length !== wanted.length) return null;
  return timingSafeEqual(actual, wanted) ? sessionId : null;
}

const SAME_SITE: Record<ResolvedSessionCookie["sameSite"], string> = {
  lax: "Lax",
  strict: "Strict",
  none: "None",
};

function setCookieHeader(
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

function rememberLifetime(options: SessionOptions): number {
  return options.rememberMaxAge ?? DEFAULT_REMEMBER_MAX_AGE;
}

/** Create a session for a user and persist it to the store. */
export async function createSession(
  user: User,
  options: SessionOptions
): Promise<Session> {
  const remember = options.remember === true;
  const session: Session = {
    id: randomBytes(32).toString("hex"),
    userId: user.id,
    expiresAt:
      clock(options) +
      (remember ? rememberLifetime(options) : lifetime(options)) * 1000,
    ...(remember ? { remember: true } : {}),
  };
  await options.store.set(session);
  return session;
}

/**
 * Rotate a session id (fixation protection — Laravel `Session::regenerate`):
 * create a fresh session for the same user, delete the old record. Preserves
 * the remember flag unless overridden. Returns null for unknown/expired ids.
 */
export async function rotateSession(
  sessionId: string,
  options: SessionOptions & { remember?: boolean }
): Promise<Session | null> {
  const current = await options.store.get(sessionId);
  if (current === null) return null;
  if (current.expiresAt <= clock(options)) {
    await options.store.delete(sessionId);
    return null;
  }
  const remember = options.remember ?? current.remember === true;
  const rotated: Session = {
    id: randomBytes(32).toString("hex"),
    userId: current.userId,
    expiresAt:
      clock(options) +
      (remember ? rememberLifetime(options) : lifetime(options)) * 1000,
    ...(remember ? { remember: true } : {}),
  };
  await options.store.set(rotated);
  await options.store.delete(sessionId);
  return rotated;
}

/**
 * Extract the session from a request's cookies: verify the HMAC signature
 * (tampered cookies resolve to null), load the record, and drop it when
 * expired. Falls back to the remember-me cookie when the session cookie is
 * absent (unless `honorRemember: false`).
 */
export async function getSession(
  request: Request,
  options: SessionOptions
): Promise<Session | null> {
  const cookie = resolveSessionCookie(options.cookie);
  const raw = parseCookies(request.headers.get("cookie"))[cookie.name];
  if (raw !== undefined) {
    const found = await loadCookieSession(raw, options);
    if (found !== null) return found;
  }
  if (options.honorRemember === false) return null;
  const rememberCookie = resolveRememberCookie(options.rememberCookie);
  if (rememberCookie.name === cookie.name) return null;
  const remembered = parseCookies(request.headers.get("cookie"))[
    rememberCookie.name
  ];
  if (remembered === undefined) return null;
  return loadCookieSession(remembered, options);
}

async function loadCookieSession(
  raw: string,
  options: SessionOptions
): Promise<Session | null> {
  const sessionId = parseSessionValue(raw, options.secret);
  if (sessionId === null) return null;
  const session = await options.store.get(sessionId);
  if (session === null) return null;
  if (session.expiresAt <= clock(options)) {
    await options.store.delete(sessionId);
    return null;
  }
  return session;
}

/**
 * Slide a session's expiry forward (returns null for unknown/expired ids;
 * expired records are deleted).
 */
export async function refreshSession(
  sessionId: string,
  options: SessionOptions
): Promise<Session | null> {
  const session = await options.store.get(sessionId);
  if (session === null) return null;
  if (session.expiresAt <= clock(options)) {
    await options.store.delete(sessionId);
    return null;
  }
  const refreshed: Session = {
    ...session,
    expiresAt: clock(options) + lifetime(options) * 1000,
  };
  await options.store.set(refreshed);
  return refreshed;
}

/** Delete a session record (cookie clearing is `destroySessionCookie`). */
export async function destroySession(
  sessionId: string,
  options: SessionOptions
): Promise<void> {
  await options.store.delete(sessionId);
}

/**
 * Serialize the `Set-Cookie` header committing a session. Handlers apply it
 * (middleware never auto-commits).
 */
export function commitSession(
  session: Session,
  options: SessionOptions
): string {
  const cookie = resolveSessionCookie(options.cookie);
  return setCookieHeader(
    cookie.name,
    serializeSessionValue(session.id, options.secret),
    cookie,
    lifetime(options)
  );
}

/** Serialize the `Set-Cookie` header clearing the session cookie. */
export function destroySessionCookie(cookie?: AuthCookieOptions): string {
  const resolved = resolveSessionCookie(cookie);
  return setCookieHeader(resolved.name, "", resolved, 0).concat(
    "; Expires=Thu, 01 Jan 1970 00:00:00 GMT"
  );
}

/**
 * Serialize the `Set-Cookie` header committing a remember-me session
 * (long-lived cookie name + lifetime). Handlers apply it; pair with
 * `destroyRememberCookie` on logout.
 */
export function commitRememberCookie(
  session: Session,
  options: SessionOptions
): string {
  const cookie = resolveRememberCookie(options.rememberCookie);
  return setCookieHeader(
    cookie.name,
    serializeSessionValue(session.id, options.secret),
    cookie,
    rememberLifetime(options)
  );
}

/** Serialize the `Set-Cookie` header clearing the remember-me cookie. */
export function destroyRememberCookie(cookie?: AuthCookieOptions): string {
  const resolved = resolveRememberCookie(cookie);
  return setCookieHeader(resolved.name, "", resolved, 0).concat(
    "; Expires=Thu, 01 Jan 1970 00:00:00 GMT"
  );
}

const SCRYPT_KEYLEN = 64;

function scryptAsync(
  password: string,
  salt: string,
  keylen: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      keylen,
      (err: Error | null, derived: Buffer): void => {
        if (err) reject(err);
        else resolve(derived);
      }
    );
  });
}

/** Hash a password with scrypt (`scrypt$salt$hash`, hex-encoded). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

/**
 * Verify a password against a `hashPassword` hash. Malformed hashes and
 * length mismatches verify as false (never throw); comparison is
 * timing-safe.
 */
export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  const parts = hash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const expectedHex = parts[2];
  if (salt === undefined || salt === "") return false;
  if (expectedHex === undefined || expectedHex === "") return false;
  let expected: Buffer;
  try {
    expected = Buffer.from(expectedHex, "hex");
  } catch {
    return false;
  }
  if (expected.length !== SCRYPT_KEYLEN) return false;
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export interface SessionManager {
  createSession(user: User): Promise<Session>;
  getSession(request: Request): Promise<Session | null>;
  refreshSession(sessionId: string): Promise<Session | null>;
  destroySession(sessionId: string): Promise<void>;
  commitSession(session: Session): string;
  destroySessionCookie(): string;
  rotateSession(sessionId: string): Promise<Session | null>;
  commitRememberCookie(session: Session): string;
  destroyRememberCookie(): string;
}

/** Bind `SessionOptions` once; every method delegates to the standalone fn. */
export function createSessionManager(options: SessionOptions): SessionManager {
  return {
    createSession: (user: User): Promise<Session> =>
      createSession(user, options),
    getSession: (request: Request): Promise<Session | null> =>
      getSession(request, options),
    refreshSession: (sessionId: string): Promise<Session | null> =>
      refreshSession(sessionId, options),
    destroySession: (sessionId: string): Promise<void> =>
      destroySession(sessionId, options),
    commitSession: (session: Session): string =>
      commitSession(session, options),
    destroySessionCookie: (): string => destroySessionCookie(options.cookie),
    rotateSession: (sessionId: string): Promise<Session | null> =>
      rotateSession(sessionId, options),
    commitRememberCookie: (session: Session): string =>
      commitRememberCookie(session, options),
    destroyRememberCookie: (): string =>
      destroyRememberCookie(options.rememberCookie),
  };
}

let sharedStore: SessionStore | undefined;

/**
 * Shared in-process memory store. Single-process dev/test fallback for
 * option-less `requireAuth()`; pass an explicit `store` anywhere else
 * (multi-process production must plug its own store).
 */
export function defaultSessionStore(): SessionStore {
  if (sharedStore === undefined) sharedStore = createMemorySessionStore();
  return sharedStore;
}
