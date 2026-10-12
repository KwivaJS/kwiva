// @kwiva/auth — identity, sessions, policies (M5).
//
// Sealed engines: node:crypto (session signing, scrypt passwords) stays
// inside `session.ts`; `react` is a peer-only dependency for `useSession`
// (never bundled by the framework).

export {
  emailPassword,
  magicLink,
  oauth,
  validateAuthConfig,
} from "./auth-config";
export type {
  AuthConfig,
  AuthCookieOptions,
  AuthProviderConfig,
  AuthProviderHooks,
  AuthSessionConfig,
  EmailPasswordProviderConfig,
  MagicLinkProviderConfig,
  OAuthProviderConfig,
  ResolveUser,
  VerifyCredential,
} from "./auth-config";
export {
  commitSession,
  createMemorySessionStore,
  createMemoryUserStore,
  createSession,
  createSessionManager,
  DEFAULT_SESSION_COOKIE,
  DEFAULT_SESSION_MAX_AGE,
  defaultSessionStore,
  destroySession,
  destroySessionCookie,
  getSession,
  hashPassword,
  refreshSession,
  resolveSessionCookie,
  verifyPassword,
} from "./session";
export type {
  ResolvedSessionCookie,
  SessionManager,
  SessionOptions,
  SessionStore,
  UserStore,
} from "./session";
export { requireAuth } from "./require-auth";
export type { RequireAuthOptions } from "./require-auth";
export { can, cannot, definePolicy } from "./define-policy";
export type { Policy, PolicyRule } from "./define-policy";
export { useSession } from "./use-session";
export type { SessionResponse, UseSessionResult } from "./use-session";
export {
  createSessionController,
  sessionController,
} from "./session-controller";
export type { SessionControllerOptions } from "./session-controller";
export type { Session, User } from "@kwiva/core";
