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
  RateLimitConfig,
  RegisterConfig,
  RegisterInput,
  RememberConfig,
  ResolveUser,
  VerifyCredential,
} from "./auth-config";
export {
  commitRememberCookie,
  commitSession,
  createMemorySessionStore,
  createMemoryUserStore,
  createSession,
  createSessionManager,
  DEFAULT_REMEMBER_COOKIE,
  DEFAULT_REMEMBER_MAX_AGE,
  DEFAULT_SESSION_COOKIE,
  DEFAULT_SESSION_MAX_AGE,
  defaultSessionStore,
  destroyRememberCookie,
  destroySession,
  destroySessionCookie,
  getSession,
  hashPassword,
  refreshSession,
  resolveRememberCookie,
  resolveSessionCookie,
  rotateSession,
  verifyPassword,
} from "./session";
export type {
  RememberOptions,
  ResolvedSessionCookie,
  SessionManager,
  SessionOptions,
  SessionStore,
  UserStore,
} from "./session";
export { requireAuth, resolveSessionParams } from "./require-auth";
export type { RequireAuthOptions, ResolvedSessionParams } from "./require-auth";
export { guestOnly } from "./guest-only";
export type { GuestOnlyOptions } from "./guest-only";
export {
  attempt,
  clientIp,
  DEFAULT_LOGIN_RATE_LIMIT,
  login,
  logout,
} from "./login";
export type {
  AttemptCredentials,
  AttemptFailure,
  AttemptResult,
  AttemptSuccess,
  IdentityOptions,
  LogoutCookies,
} from "./login";
export { createRateLimiter, defaultRateLimiter } from "./rate-limit";
export type {
  RateLimiter,
  RateLimitResult,
  RateLimitWindow,
} from "./rate-limit";
export { createAuthController } from "./auth-controller";
export type { AuthControllerOptions } from "./auth-controller";
export { can, cannot, definePolicy, splitAbility } from "./define-policy";
export type {
  DefinePolicyOptions,
  Policy,
  PolicyBeforeHook,
  PolicyRule,
} from "./define-policy";
export { authorize, authorizeGate, whereCan } from "./abilities";
export { checkGate, defineGate } from "./define-gate";
export type { Gate, GateCheck } from "./define-gate";
export {
  getDefaultRegistry,
  policiesFromModules,
  policyFor,
  PolicyRegistry,
  registerPolicies,
  resetDefaultRegistry,
  segmentCandidates,
} from "./policy-registry";
export type {
  DiscoveredAbilities,
  PolicyRegistryLike,
} from "./policy-registry";
export {
  AbilitiesProvider,
  getAmbientAbilities,
  setAmbientAbilities,
  useCan,
} from "./use-can";
export type { AbilityMap } from "./use-can";
export { useSession } from "./use-session";
export type { SessionResponse, UseSessionResult } from "./use-session";
export {
  createSessionController,
  sessionController,
} from "./session-controller";
export type { SessionControllerOptions } from "./session-controller";
export type { Session, User } from "@kwiva/core";
