// Auto-exposed model CRUD routes — mounts `@kwivajs/data`'s `restRoutes()`
// specs on the Kwiva HTTP engine (`11-server.md#model-crud-auto-routes`). Each
// spec becomes one Kwiva RouteDefinition so it travels the same pipeline as
// controller routes: context, middleware, bindings, authorization and the
// shared error envelope. Model-declared permissions are always enforced when
// present; identity and tenant come from the request.

import { currentTenant, type AppContext, type Resolver } from "@kwivajs/core";
import {
  boundOf,
  registeredModels,
  restRoutes,
  type RestRequest,
  type RestResponse,
  type RestRouteSpec,
} from "@kwivajs/data";

type RestAccess = NonNullable<RestRequest["access"]>;

import type {
  HttpMethod,
  RouteDefinition,
} from "../controller/define-controller";
import { mountRoutes } from "./mount";
import type { AppServer } from "./server";

export interface RestAccessInput {
  /** The bound model whose REST routes are being served. */
  readonly model: object;
  /** The per-request context (actor, tenant, abilities). */
  readonly ctx: unknown;
  /** Access already resolved from identity, tenant and permissions. */
  readonly access: RestAccess;
}

/**
 * Contributes extra access for a model without teaching `@kwivajs/http` about
 * the contributor's package (Panel supplies field policy and row scoping).
 */
export type RestAccessContributor = (
  input: RestAccessInput
) => Partial<RestAccess> | Promise<Partial<RestAccess>>;

export interface AutoRouteOptions {
  /** App kernel — required for the shared pipeline. */
  readonly appCtx?: AppContext;
  /** Per-request resolvers forwarded to the pipeline. */
  readonly resolvers?: Array<[string, Resolver]>;
  /** @deprecated model permissions are enforced whenever a model declares one. */
  readonly enforcePermissions?: boolean;
  /** Optional per-model access contribution (field policy, row scope). */
  readonly access?: RestAccessContributor;
}

interface RestCtx {
  params: Record<string, string>;
  query: Record<string, string | string[] | undefined>;
  body: unknown;
  user?: { id?: string } | null;
  tenant?: { id?: string } | null;
}

/** Resolve the explicit actor/tenant/permission input for one request. */
function accessOf(ctx: RestCtx, appCtx?: AppContext): RestAccess {
  const tenantId = ctx.tenant?.id ?? currentTenant()?.tenantId;
  const permissions = appCtx?.permissions;
  const can =
    permissions === undefined
      ? undefined
      : (ability: string) => permissions.can(ctx as never, ability);
  return {
    ...(ctx.user?.id !== undefined ? { actor: ctx.user.id } : {}),
    ...(tenantId !== undefined ? { tenantId } : {}),
    ...(can !== undefined ? { can } : {}),
  };
}

function toResponse(res: RestResponse): Response {
  return res.status === 204
    ? new Response(null, { status: 204 })
    : Response.json(res.body, { status: res.status });
}

/** Merge a contribution without letting an explicit `undefined` erase base. */
function mergeAccess(
  base: RestAccess,
  extra: Partial<RestAccess> | undefined
): RestAccess {
  if (extra === undefined) return base;
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined) merged[key] = value;
  }
  return merged as RestAccess;
}

/** Wrap one data REST spec as a Kwiva RouteDefinition. */
function syntheticRoute(
  modelName: string | undefined,
  model: object,
  spec: RestRouteSpec,
  appCtx?: AppContext,
  contribute?: RestAccessContributor
): RouteDefinition {
  const tag = spec.path
    .replace(/\/:[^/]+$/, "")
    .split("/")
    .filter((segment) => segment !== "")
    .at(-1);
  const permission =
    spec.permission === undefined
      ? undefined
      : `${spec.permission}.${spec.action}`;
  return {
    method: spec.method as HttpMethod,
    path: spec.path,
    fullPath: spec.path,
    routeId: `${modelName ?? "Model"}.${spec.action}`,
    middleware: [],
    beforeHandle: [],
    afterHandle: [],
    ...(spec.input !== undefined ? { input: spec.input as never } : {}),
    ...(spec.output !== undefined ? { output: spec.output as never } : {}),
    ...(tag !== undefined
      ? { summary: `${spec.action} ${tag}`, tags: [tag] }
      : {}),
    ...(permission !== undefined ? { permission } : {}),
    handler: async (ctx) => {
      const restCtx = ctx as unknown as RestCtx;
      const base = accessOf(restCtx, appCtx);
      const extra =
        contribute === undefined
          ? undefined
          : await contribute({ model, ctx: restCtx, access: base });
      const res = await spec.handler({
        params: restCtx.params,
        query: restCtx.query,
        body: restCtx.body,
        access: mergeAccess(base, extra),
      });
      return toResponse(res);
    },
  };
}

/** Mount data's REST specs for the given models (default: all registered). */
export function mountAutoRoutes(
  server: AppServer,
  models?: object[],
  options: AutoRouteOptions = {}
): RouteDefinition[] {
  const targets = models ?? registeredModels();
  const mounted: RouteDefinition[] = [];
  for (const model of targets) {
    const bound = boundOf(model) as { name?: string } | undefined;
    for (const spec of restRoutes(model as never)) {
      mounted.push(
        syntheticRoute(bound?.name, model, spec, options.appCtx, options.access)
      );
    }
  }
  if (mounted.length === 0) return mounted;
  if (options.appCtx === undefined) {
    throw new Error(
      "mountAutoRoutes requires appCtx: the Kwiva HTTP engine always runs the request pipeline"
    );
  }
  mountRoutes(server, mounted, options.appCtx, options.resolvers);
  return mounted;
}
