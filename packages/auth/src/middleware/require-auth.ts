// requireAuth — Better Auth session middleware.
//
// Resolves the BA session from the request cookies/headers, maps it to Kwiva's
// `Session`/`User`, attaches `ctx.session`/`ctx.user`/`ctx.can`, stashes the
// ambient `AuthScope` and runs downstream inside `runWithAuth`. Short-circuits
// to the standard `UNAUTHORIZED` error when signed out.
//
// The BA instance comes from explicit options, the app state installed by
// `createAuthRuntime`, or the validated `src/config/auth.ts` section.

import {
  isRecord,
  runWithAuth,
  stashAuthScope,
  type AuthScope,
  type ConfigDefinition,
  type Session,
  type User,
} from "@kwivajs/core";
import { error, type Middleware } from "@kwivajs/http";

import { permissionView, type BaPermissionView } from "../authorization/bridge";
import {
  validateAuthConfig,
  type AuthAuthorizationConfig,
  type AuthConfig,
} from "../config";
import { splitAbility } from "../policy/dispatch";
import type { Policy } from "../policy/define-policy";
import { decide } from "../policy/precedence";
import {
  getDefaultRegistry,
  policyFor,
  policyRegistryOf,
  toPolicyRegistry,
  type PolicyRegistryLike,
} from "../policy/registry";
import {
  createBetterAuthInstance,
  type AuthInstance,
} from "../server/instance";
import { resolveSession, type AuthSessionResult } from "../server/session";

/** Options shared by `requireAuth` and `guestOnly`. */
export interface AuthMiddlewareOptions {
  /** Explicit auth instance (default: app state, then the config section). */
  auth?: AuthInstance;
  /** Policy source for `ctx.can` and the ambient scope. */
  policies?: PolicyRegistryLike | Record<string, Policy<never>>;
  /** BA authorization config (default: `auth.authorization`). */
  authorization?: AuthAuthorizationConfig;
}

export type RequireAuthOptions = AuthMiddlewareOptions;

function configSection(ctx: {
  context: { config: ConfigDefinition };
}): AuthConfig | undefined {
  const section = ctx.context.config["auth"];
  if (section === undefined) return undefined;
  validateAuthConfig(section);
  return section;
}

function isInstance(value: unknown): value is AuthInstance {
  return (
    isRecord(value) &&
    typeof value["handler"] === "function" &&
    isRecord(value["api"])
  );
}

/** Resolve the auth instance for a middleware step (never global). */
export function resolveAuthInstance(
  ctx: {
    context: { config: ConfigDefinition; state: Record<string, unknown> };
  },
  options: AuthMiddlewareOptions
): AuthInstance {
  if (options.auth !== undefined) return options.auth;
  const fromState = ctx.context.state["auth"];
  if (isInstance(fromState)) return fromState;
  const section = configSection(ctx);
  if (section === undefined) {
    throw new Error("auth: no auth instance or `src/config/auth.ts` section");
  }
  return createBetterAuthInstance(section);
}

/**
 * Resolve the policy registry for one request. Precedence: the middleware
 * option, then `auth.authorization.policies` from the config section, then the
 * registry installed on the app, then the deprecated process default.
 */
export function resolveAuthRegistry(
  ctx: {
    context: { config: ConfigDefinition; state: Record<string, unknown> };
  },
  options: AuthMiddlewareOptions = {}
): PolicyRegistryLike {
  if (options.policies !== undefined) return toPolicyRegistry(options.policies);
  const configured = configSection(ctx)?.authorization?.policies;
  if (configured !== undefined) return toPolicyRegistry(configured);
  return policyRegistryOf(ctx.context) ?? getDefaultRegistry();
}

function rolesOf(user: User): readonly string[] {
  const role = user["role"];
  return typeof role === "string" && role !== "" ? role.split(",") : [];
}

function organizationRoleOf(session: Session | null): string | undefined {
  const role = session?.["activeOrganizationRole"];
  return typeof role === "string" ? role : undefined;
}

/** Build the ambient scope for a resolved session. */
export function authScopeFor(
  resolved: AuthSessionResult,
  registry: PolicyRegistryLike,
  view: BaPermissionView
): AuthScope {
  const organizationId = resolved.session?.["activeOrganizationId"];
  const organizationRole = organizationRoleOf(resolved.session);
  return {
    user: resolved.user,
    policies: registry,
    ...(resolved.session !== null ? { session: resolved.session } : {}),
    roles: rolesOf(resolved.user as User),
    ...(typeof organizationId === "string" ? { organizationId } : {}),
    ...(organizationRole !== undefined ? { organizationRole } : {}),
    permissions: view,
  };
}

/** `requireAuth` middleware — attach session/user or short-circuit 401. */
export function requireAuth(options: RequireAuthOptions = {}): Middleware {
  return {
    step: async (ctx, next) => {
      const instance = resolveAuthInstance(ctx, options);
      const resolved = await resolveSession(instance, ctx.request);
      if (resolved.session === null || resolved.user === null) {
        return error("UNAUTHORIZED", "Authentication required");
      }
      const registry = resolveAuthRegistry(ctx, options);
      const authorization =
        options.authorization ?? configSection(ctx)?.authorization;
      const view = permissionView(authorization, {
        roles: rolesOf(resolved.user),
        organizationRole: organizationRoleOf(resolved.session) ?? undefined,
      });
      const can = (ability: string, resource?: unknown): boolean => {
        const { segment, action } = splitAbility(ability);
        return decide<unknown>({
          ability,
          action,
          user: resolved.user,
          policy: policyFor(segment, registry) as Policy<unknown> | undefined,
          abilities: view,
          resource,
        }).allowed;
      };
      const scope = authScopeFor(resolved, registry, view);
      // Stashed so the pipeline re-enters the scope around downstream phases.
      stashAuthScope(ctx, scope);
      return runWithAuth(scope, () =>
        next({ session: resolved.session, user: resolved.user, can })
      );
    },
  };
}
