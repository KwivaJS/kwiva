// AuthRuntime — boot-built owner of the auth engine instance and policy scope.
//
// One runtime per app: it creates the instance from the validated config,
// mounts it through `install`, installs the app-scoped policy registry and the
// HTTP permission checker. Middleware reads the instance from app state, so
// nothing is process-global.

import type { AppContext } from "@kwivajs/core";

import type { AuthConfig } from "./config/auth-config";
import {
  normalizeAuthConfig,
  type NormalizedAuthConfig,
} from "./config/auth-config";
import type { RequireAuthOptions } from "./middleware/require-auth";
import {
  composeRegistries,
  installPermissionChecker,
  installPolicyRegistry,
  toPolicyRegistry,
  uninstallPolicyRegistry,
} from "./policy";
import type { Policy, PolicyRegistryLike } from "./policy";
import {
  createBetterAuthInstance,
  mountBetterAuth,
  type AuthInstance,
} from "./server/instance";
import type { BuiltPlugins } from "./plugins/build";
import { buildPlugins } from "./plugins/build";

export interface AuthRuntimeConfig {
  /** The validated `src/config/auth.ts` section. */
  config: AuthConfig;
  /** Kwiva policies registered for ambient checks. */
  policies?: PolicyRegistryLike | Record<string, Policy<never>>;
  /** Pre-built auth instance (tests); otherwise created from `config`. */
  instance?: AuthInstance;
}

/** A boot-built, disposable auth runtime. */
export interface AuthRuntime {
  readonly instance: AuthInstance;
  readonly config: NormalizedAuthConfig;
  readonly plugins: BuiltPlugins;
  /** Options for `requireAuth` / `guestOnly`. */
  readonly middlewareOptions: RequireAuthOptions;
  /** Mount the handler, install the registry and permission checker. */
  install(
    app: AppContext,
    server?: Parameters<typeof mountBetterAuth>[0]
  ): void;
  /** Release app-scoped registrations owned by this runtime. */
  dispose(): void;
}

/** The policy registry for one app: runtime option first, then config. */
function runtimeRegistry(
  config: AuthRuntimeConfig,
  normalized: NormalizedAuthConfig
): PolicyRegistryLike | undefined {
  const configured = normalized.authorization?.policies;
  return composeRegistries(
    config.policies === undefined
      ? undefined
      : toPolicyRegistry(config.policies),
    configured === undefined ? undefined : toPolicyRegistry(configured)
  );
}

/** Build the auth runtime from a validated config section. */
export function createAuthRuntime(config: AuthRuntimeConfig): AuthRuntime {
  const normalized = normalizeAuthConfig(config.config);
  const instance = config.instance ?? createBetterAuthInstance(config.config);
  const plugins = buildPlugins(normalized.plugins);
  const registry = runtimeRegistry(config, normalized);
  let installedOn: AppContext | undefined;
  return {
    instance,
    config: normalized,
    plugins,
    middlewareOptions: {
      auth: instance,
      ...(registry !== undefined ? { policies: registry } : {}),
      ...(normalized.authorization !== undefined
        ? { authorization: normalized.authorization }
        : {}),
    },
    install(app: AppContext, server?): void {
      app.state["auth"] = instance;
      if (registry !== undefined) installPolicyRegistry(app, registry);
      installPermissionChecker(app, registry);
      installedOn = app;
      if (server !== undefined) mountBetterAuth(server, normalized, instance);
    },
    dispose(): void {
      if (installedOn !== undefined) {
        uninstallPolicyRegistry(installedOn, registry);
      }
      installedOn = undefined;
    },
  };
}
