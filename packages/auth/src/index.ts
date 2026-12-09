// @kwiva/auth — identity, sessions, policies.
//
// Better Auth is the sole auth engine and is sealed inside this package: app
// code imports only `@kwiva/*`. Kwiva keeps the stable surfaces around it:
// config validation, Elysia mounting, session -> AuthScope mapping,
// `requireAuth`/`guestOnly`, the policy/gate authorization APIs and the client
// hooks. `react` is a peer-only dependency for the client hooks.

export {
  emailPassword,
  magicLink,
  normalizeAuthConfig,
  oauth,
  validateAuthConfig,
} from "./config";
export type {
  AuthAbilityMapping,
  AuthAdvancedConfig,
  AuthAuthorizationConfig,
  AuthClientConfig,
  AuthConfig,
  AuthCookieOptions,
  AuthPluginConfig,
  AuthPluginKind,
  AuthProviderConfig,
  AuthRateLimitConfig,
  AuthSessionConfig,
  AuthTestConfig,
  EmailPasswordConfig,
  EmailPasswordProviderConfig,
  EmailVerificationConfig,
  MagicLinkProviderConfig,
  NormalizedAuthConfig,
  OAuthProviderConfig,
  SecondaryStorageConfig,
  SocialProviderConfig,
} from "./config";

export {
  authScopeFor,
  guestOnly,
  requireAuth,
  resolveAuthInstance,
} from "./middleware";
export type {
  AuthMiddlewareOptions,
  GuestOnlyOptions,
  RequireAuthOptions,
} from "./middleware";

export {
  can,
  cannot,
  definePolicy,
  installPermissionChecker,
  policyBa,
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
  checkServerPermission,
  permissionView,
  permissionViewOf,
  statementsAllow,
  statementsFor,
} from "./authorization";
export type { BaPermissionView } from "./authorization";

export {
  AbilitiesProvider,
  createKwivaAuthClient,
  getAmbientAbilities,
  setAmbientAbilities,
  useCan,
  useClientSession,
  useSession,
} from "./client";
export type {
  AbilityMap,
  KwivaAuthClient,
  KwivaAuthClientOptions,
  SessionClient,
  SessionResponse,
  UseSessionResult,
} from "./client";

export {
  buildBetterAuthOptions,
  createBetterAuthInstance,
  createKvSecondaryStorage,
  createSecondaryStorage,
  instanceFor,
  mountBetterAuth,
  resolveAuthSecret,
  resolveAuthScope,
  resolveSession,
  toAuthScope,
  withAuthScope,
} from "./server";
export type {
  AuthSessionResult,
  BetterAuthInstance,
  SecondaryStorage,
} from "./server";

export { buildPlugins, clientPluginFor, serverPluginFor } from "./plugins";
export type { BuiltPlugins } from "./plugins";

export { createBetterAuthProvider } from "./provider";
export type {
  BetterAuthDefinition,
  BetterAuthProviderOptions,
} from "./provider";

export type { Session, User } from "@kwiva/core";
export { createAuthRuntime } from "./runtime";
export type { AuthRuntime, AuthRuntimeConfig } from "./runtime";
