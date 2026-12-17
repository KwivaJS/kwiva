// Panel's contribution to auto-REST access (Panel plan §8.2/§8.3).
//
// `@kwivajs/http` owns a generic access seam; this module turns Panel resource
// descriptors into field policy, query scope and row authorization. Panel
// never weakens the model permission: these are additional gates.

import type { RestAccessContributor } from "@kwivajs/http";

import type { PanelDescriptorBase } from "../core/unit";
import type { PanelFactoryOptions } from "../factories";

/** One field's read/write abilities (omitted means unrestricted). */
export interface PanelFieldAbility {
  readonly read?: string;
  readonly write?: string;
}

/** The runtime shape of a discovered `definePanelResource` descriptor. */
export interface PanelResourceUnit extends PanelFactoryOptions {
  readonly kind: string;
  readonly model?: object;
  readonly slug?: string;
  readonly fields?: Readonly<Record<string, PanelFieldAbility>>;
  readonly scope?: (query: unknown, ctx: unknown) => unknown;
  readonly authorizeRow?: (row: unknown, ctx: unknown) => boolean;
}

function resourcesOf(units: readonly object[]): PanelResourceUnit[] {
  return units.filter(
    (unit) =>
      (unit as PanelDescriptorBase).kind === "panel.resource" &&
      typeof (unit as PanelResourceUnit).model === "object"
  ) as PanelResourceUnit[];
}

function fieldPolicyOf(
  resource: PanelResourceUnit,
  can: ((ability: string) => boolean | Promise<boolean>) | undefined
): { can(action: "read" | "write", field: string): boolean } | undefined {
  const fields = resource.fields;
  if (fields === undefined) return undefined;
  return {
    can(action, field) {
      const rule = fields[field];
      if (rule === undefined) return true;
      const required = action === "read" ? rule.read : rule.write;
      if (required === undefined) return true;
      // Field policy is synchronous; an async checker fails closed.
      return can?.(required) === true;
    },
  };
}

/**
 * Build the REST access contributor for the discovered Panel units. A model
 * with no Panel resource is untouched.
 */
export function panelRestAccess(
  units: readonly object[]
): RestAccessContributor {
  const resources = resourcesOf(units);
  return ({ model, ctx, access }) => {
    const resource = resources.find((entry) => entry.model === model);
    if (resource === undefined) return {};
    const fieldPolicy = fieldPolicyOf(resource, access.can);
    return {
      ...(fieldPolicy !== undefined ? { fieldPolicy } : {}),
      ...(resource.scope !== undefined
        ? { scope: (query: unknown) => resource.scope?.(query, ctx) }
        : {}),
      ...(resource.authorizeRow !== undefined
        ? {
            authorizeRow: (row: unknown) =>
              resource.authorizeRow?.(row, ctx) === true,
          }
        : {}),
    };
  };
}
