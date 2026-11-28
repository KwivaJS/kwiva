// @kwiva/auth — identity, sessions, policies (M5).
//
// Runtime crypto uses Web Crypto / Bun.CryptoHasher; legacy scrypt password
// verification keeps node:crypto in `session/password.ts` (documented
// exception). `react` is a peer-only dependency for `useSession`.

export { emailPassword, magicLink, oauth, validateAuthConfig } from "./config";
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
} from "./config";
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
export * from "./identity";
export { requireAuth, resolveSessionParams } from "./middleware";
export type { RequireAuthOptions, ResolvedSessionParams } from "./middleware";
export { guestOnly } from "./middleware";
export type { GuestOnlyOptions } from "./middleware";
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
  TrustProxy,
} from "./login";
export { createRateLimiter, defaultRateLimiter } from "./login";
export type { RateLimiter, RateLimitResult, RateLimitWindow } from "./login";
export { createAuthController } from "./controller";
export type { AuthControllerOptions } from "./controller";
export {
  can,
  cannot,
  definePolicy,
  installPermissionChecker,
  splitAbility,
} from "./policy";
export type {
  DefinePolicyOptions,
  Policy,
  PolicyBeforeHook,
  PolicyRule,
} from "./policy";
export { authorize, authorizeGate, whereCan } from "./policy";
export { checkGate, defineGate } from "./gate";
export type { Gate, GateCheck } from "./gate";
export {
  getDefaultRegistry,
  policiesFromModules,
  policyFor,
  PolicyRegistry,
  registerPolicies,
  resetDefaultRegistry,
  segmentCandidates,
} from "./policy";
export type { DiscoveredAbilities, PolicyRegistryLike } from "./policy";
export {
  AbilitiesProvider,
  getAmbientAbilities,
  setAmbientAbilities,
  useCan,
} from "./client";
export type { AbilityMap } from "./client";
export { useSession } from "./client";
export type { SessionResponse, UseSessionResult } from "./client";
export { createSessionController, sessionController } from "./controller";
export type { SessionControllerOptions } from "./controller";
export type { Session, User } from "@kwiva/core";
export { createAuthRuntime } from "./runtime";
export type { AuthRuntime, AuthRuntimeConfig } from "./runtime";
