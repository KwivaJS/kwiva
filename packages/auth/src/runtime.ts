// AuthRuntime — boot-built owner of identity state. Replaces the need to
// re-resolve options per request and gives multi-app hosts explicit ownership.
// Existing factories stay unchanged; the runtime is an additive composition
// helper that produces their option bags.

import type { AppContext } from "@kwiva/core";

import type { AuthControllerOptions } from "./controller";
import type {
  AuthCookieOptions,
  AuthProviderConfig,
  ResolveUser,
  VerifyCredential,
} from "./config";
import { createRateLimiter } from "./login";
import type { RateLimiter, RateLimitWindow } from "./login";
import { installPermissionChecker } from "./policy";
import { registerPolicies, resetDefaultRegistry } from "./policy";
import type { PolicyRegistryLike, Policy } from "./policy";
import type { SessionStore, UserStore } from "./session";
import { createMemorySessionStore, createMemoryUserStore } from "./session";

export interface AuthRuntimeConfig {
  readonly secret: string;
  readonly maxAge?: number;
  readonly cookie?: AuthCookieOptions;
  readonly rememberMaxAge?: number;
  readonly rememberCookie?: AuthCookieOptions;
  readonly honorRemember?: boolean;
  readonly users?: UserStore;
  readonly store?: SessionStore;
  readonly limiter?: RateLimiter;
  readonly loginRateLimit?: RateLimitWindow | null;
  readonly trustProxy?: boolean | number;
  readonly verify?: VerifyCredential;
  readonly resolveUser?: ResolveUser;
  readonly providers?: AuthProviderConfig[];
  readonly register?: AuthControllerOptions["register"];
  readonly policies?: PolicyRegistryLike | Record<string, Policy<never>>;
}

/** A boot-built, disposable identity runtime. */
export interface AuthRuntime {
  readonly users: UserStore;
  readonly store: SessionStore;
  readonly limiter: RateLimiter;
  /** Options for `createAuthController`. */
  readonly controllerOptions: AuthControllerOptions;
  /** Options for `requireAuth` / `guestOnly`. */
  readonly middlewareOptions: AuthControllerOptions;
  /** Register policies and install the HTTP permission checker. */
  install(app: AppContext): void;
  /** Release process-wide policy registrations owned by this runtime. */
  dispose(): void;
}

/** Build an identity runtime from already-validated config and explicit seams. */
export function createAuthRuntime(config: AuthRuntimeConfig): AuthRuntime {
  const users = config.users ?? createMemoryUserStore();
  const store = config.store ?? createMemorySessionStore();
  const limiter = config.limiter ?? createRateLimiter();
  const shared: AuthControllerOptions = {
    secret: config.secret,
    store,
    users,
    limiter,
    ...(config.maxAge !== undefined ? { maxAge: config.maxAge } : {}),
    ...(config.cookie !== undefined ? { cookie: config.cookie } : {}),
    ...(config.rememberMaxAge !== undefined
      ? { rememberMaxAge: config.rememberMaxAge }
      : {}),
    ...(config.rememberCookie !== undefined
      ? { rememberCookie: config.rememberCookie }
      : {}),
    ...(config.honorRemember !== undefined
      ? { honorRemember: config.honorRemember }
      : {}),
    ...(config.loginRateLimit !== undefined
      ? { loginRateLimit: config.loginRateLimit }
      : {}),
    ...(config.trustProxy !== undefined
      ? { trustProxy: config.trustProxy }
      : {}),
    ...(config.verify !== undefined ? { verify: config.verify } : {}),
    ...(config.resolveUser !== undefined
      ? { resolveUser: config.resolveUser }
      : {}),
    ...(config.providers !== undefined ? { providers: config.providers } : {}),
    ...(config.register !== undefined ? { register: config.register } : {}),
    ...(config.policies !== undefined ? { policies: config.policies } : {}),
  };
  return {
    users,
    store,
    limiter,
    controllerOptions: shared,
    middlewareOptions: shared,
    install(app: AppContext): void {
      if (config.policies !== undefined) {
        registerPolicies(config.policies as Record<string, Policy<never>>);
      }
      installPermissionChecker(app);
    },
    dispose(): void {
      resetDefaultRegistry();
    },
  };
}
