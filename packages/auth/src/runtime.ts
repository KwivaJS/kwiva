// AuthRuntime — boot-built owner of the Better Auth instance.
//
// One runtime per app: it creates the BA instance from the validated config,
// mounts it through `install`, registers Kwiva policies and installs the HTTP
// permission checker. Middleware reads the instance from app state, so nothing
// is process-global.

import type { AppContext } from "@kwiva/core";

import type { AuthConfig } from "./config/auth-config";
import {
  normalizeAuthConfig,
  type NormalizedAuthConfig,
} from "./config/auth-config";
import type { RequireAuthOptions } from "./middleware/require-auth";
import { installPermissionChecker, registerPolicies } from "./policy";
import type { Policy, PolicyRegistryLike } from "./policy";
import {
  createBetterAuthInstance,
  mountBetterAuth,
  type BetterAuthInstance,
} from "./server/instance";
import type { BuiltPlugins } from "./plugins/build";
import { buildPlugins } from "./plugins/build";

export interface AuthRuntimeConfig {
  /** The validated `src/config/auth.ts` section. */
  config: AuthConfig;
  /** Kwiva policies registered for ambient checks. */
  policies?: PolicyRegistryLike | Record<string, Policy<never>>;
  /** Pre-built BA instance (tests); otherwise created from `config`. */
  instance?: BetterAuthInstance;
}

/** A boot-built, disposable auth runtime. */
export interface AuthRuntime {
  readonly instance: BetterAuthInstance;
  readonly config: NormalizedAuthConfig;
  readonly plugins: BuiltPlugins;
  /** Options for `requireAuth` / `guestOnly`. */
  readonly middlewareOptions: RequireAuthOptions;
  /** Mount the BA handler and install the permission checker. */
  install(
    app: AppContext,
    server?: Parameters<typeof mountBetterAuth>[0]
  ): void;
  /** Release app-scoped registrations owned by this runtime. */
  dispose(): void;
}

/** Build the auth runtime from a validated config section. */
export function createAuthRuntime(config: AuthRuntimeConfig): AuthRuntime {
  const normalized = normalizeAuthConfig(config.config);
  const instance = config.instance ?? createBetterAuthInstance(config.config);
  const plugins = buildPlugins(normalized.plugins);
  return {
    instance,
    config: normalized,
    plugins,
    middlewareOptions: {
      auth: instance,
      ...(config.policies !== undefined ? { policies: config.policies } : {}),
      ...(normalized.authorization !== undefined
        ? { authorization: normalized.authorization }
        : {}),
    },
    install(app: AppContext, server?): void {
      app.state["auth"] = instance;
      if (config.policies !== undefined) {
        registerPolicies(config.policies as Record<string, Policy<never>>);
      }
      installPermissionChecker(app);
      if (server !== undefined) mountBetterAuth(server, normalized);
    },
    dispose(): void {
      // The instance is app-owned; nothing process-global to clear here.
    },
  };
}
