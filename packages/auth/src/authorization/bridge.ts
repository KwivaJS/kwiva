// BA authorization bridge.
//
// Better Auth's admin/organization plugins own roles and ACL statements.
// Kwiva keeps its row-aware policies and gates, and composes over BA:
//   1. an explicit Kwiva policy decides when it answers for the ability;
//   2. otherwise the BA-derived permission view decides;
//   3. otherwise the check is denied.
//
// The synchronous view is computed from the same role statements used to
// build the BA plugins, so request-time checks need no await. Server code that
// needs the engine's own answer can call `checkServerPermission`, which
// delegates to `auth.api.userHasPermission` / `auth.api.hasPermission`.

import type { AuthScope } from "@kwivajs/core";

import type {
  AuthAbilityMapping,
  AuthAuthorizationConfig,
} from "../config/auth-config";

function split(ability: string): { segment: string; action: string } {
  const dot = ability.indexOf(".");
  return dot === -1
    ? { segment: ability, action: "" }
    : { segment: ability.slice(0, dot), action: ability.slice(dot + 1) };
}

/** Synchronous permission view carried on the auth scope. */
export interface BaPermissionView {
  /** True when a BA role grants the ability. */
  allows(ability: string): boolean;
  /** Every configured ability granted to this identity. */
  granted(): readonly string[];
  /** Role names the view was derived from. */
  roles(): readonly string[];
}

/** Merged `{ resource: actions }` statements for the identity. */
export function statementsFor(
  config: AuthAuthorizationConfig | undefined,
  roles: readonly string[],
  organizationRole?: string
): Record<string, string[]> {
  const statements: Record<string, string[]> = {};
  const all = [
    ...roles,
    ...(organizationRole !== undefined ? [organizationRole] : []),
  ];
  for (const role of all) {
    const roleStatements = config?.roles?.[role];
    if (roleStatements === undefined) continue;
    for (const [resource, actions] of Object.entries(roleStatements)) {
      const merged = new Set([...(statements[resource] ?? []), ...actions]);
      statements[resource] = [...merged];
    }
  }
  return statements;
}

function mappingFor(
  ability: string,
  config: AuthAuthorizationConfig | undefined
): AuthAbilityMapping {
  const configured = config?.abilities?.[ability];
  if (configured !== undefined) return configured;
  const { segment, action } = split(ability);
  return { resource: segment, actions: [action] };
}

/** Does the merged statement set grant `ability`? */
export function statementsAllow(
  statements: Record<string, string[]>,
  mapping: AuthAbilityMapping
): boolean {
  const allowed = statements[mapping.resource];
  if (allowed === undefined) return false;
  return mapping.actions.every((action) => allowed.includes(action));
}

/** Build the sync permission view for one scope. */
export function permissionView(
  config: AuthAuthorizationConfig | undefined,
  scope: Pick<AuthScope, "roles" | "organizationRole">
): BaPermissionView {
  const roles = scope.roles ?? [];
  const statements = statementsFor(config, roles, scope.organizationRole);
  const abilities = Object.keys(config?.abilities ?? {});
  return {
    allows(ability: string): boolean {
      return statementsAllow(statements, mappingFor(ability, config));
    },
    granted(): readonly string[] {
      return abilities.filter((ability) =>
        statementsAllow(statements, mappingFor(ability, config))
      );
    },
    roles(): readonly string[] {
      return roles;
    },
  };
}

/** Read a permission view stashed on an auth scope (undefined when absent). */
export function permissionViewOf(
  scope: AuthScope | undefined
): BaPermissionView | undefined {
  const value = scope?.permissions;
  if (
    typeof value === "object" &&
    value !== null &&
    typeof (value as BaPermissionView).allows === "function"
  ) {
    return value as BaPermissionView;
  }
  return undefined;
}

/** Minimal structural view of the BA permission APIs we delegate to. */
interface PermissionApi {
  userHasPermission?(input: {
    headers: Headers;
    body: { permissions: Record<string, string[]> };
  }): Promise<{ success?: boolean } | boolean>;
  hasPermission?(input: {
    headers: Headers;
    body: { permissions: Record<string, string[]> };
  }): Promise<{ success?: boolean } | boolean>;
}

function succeeded(result: { success?: boolean } | boolean): boolean {
  if (result === true) return true;
  return result !== false && result.success === true;
}

/**
 * Ask the BA admin/organization plugin for one ability. Deny by default: a
 * missing plugin API or a thrown engine error resolves to false.
 */
export async function checkServerPermission(
  api: unknown,
  headers: Headers,
  ability: string,
  config: AuthAuthorizationConfig | undefined,
  scope: AuthScope
): Promise<boolean> {
  const mapping = mappingFor(ability, config);
  const permissions = { [mapping.resource]: mapping.actions };
  const permissionApi = api as PermissionApi;
  try {
    if (mapping.scope === "organization" && permissionApi.hasPermission) {
      return succeeded(
        await permissionApi.hasPermission({ headers, body: { permissions } })
      );
    }
    if (permissionApi.userHasPermission) {
      return succeeded(
        await permissionApi.userHasPermission({
          headers,
          body: { permissions },
        })
      );
    }
    if (permissionApi.hasPermission) {
      return succeeded(
        await permissionApi.hasPermission({ headers, body: { permissions } })
      );
    }
  } catch {
    return false;
  }
  return permissionView(config, scope).allows(ability);
}
