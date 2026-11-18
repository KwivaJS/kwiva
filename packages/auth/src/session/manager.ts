// Session lifecycle + manager — create/get/refresh/rotate/destroy, cookie
// commits, and the shared default store (M5).
//
// Middleware never auto-commits: `commitSession`, `commitRememberCookie`,
// `destroySessionCookie`, and `destroyRememberCookie` return `Set-Cookie`
// header strings for handlers to apply.

import { randomBytes } from "node:crypto";

import type { Session, User } from "@kwiva/core";
import { parseCookies } from "@kwiva/http";

import type { AuthCookieOptions } from "../config/auth-config";
import {
  rememberLifetime,
  resolveRememberCookie,
  resolveSessionCookie,
  setCookieHeader,
  type SessionOptions,
} from "./cookies";
import {
  clock,
  lifetime,
  parseSessionValue,
  serializeSessionValue,
} from "./signing";
import { createMemorySessionStore, type SessionStore } from "./store";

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
