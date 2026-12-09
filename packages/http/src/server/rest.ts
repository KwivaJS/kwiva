// Auto-exposed model CRUD routes — mounts `@kwiva/data`'s `restRoutes()`
// specs onto Elysia (`11-server.md#model-crud-auto-routes`). Each spec becomes
// one Kwiva RouteDefinition so it travels the same pipeline as controller
// routes: context, middleware, bindings, authorization and the shared error
// envelope. Model-declared permissions are always enforced when present;
// identity and tenant come from the request.

import { Elysia } from "elysia";

import { currentTenant, type AppContext, type Resolver } from "@kwiva/core";
import {
  boundOf,
  registeredModels,
  restRoutes,
  type RestRequest,
  type RestResponse,
  type RestRouteSpec,
} from "@kwiva/data";

type RestAccess = NonNullable<RestRequest["access"]>;

import {
  routeDetail,
  type HttpMethod,
  type RouteDefinition,
} from "../controller/define-controller";
import { mountRoutes } from "./mount";
import { callRoute } from "./dispatch";

export interface AutoRouteOptions {
  /** App kernel — required for the shared pipeline. */
  readonly appCtx?: AppContext;
  /** Per-request resolvers forwarded to the pipeline. */
  readonly resolvers?: Array<[string, Resolver]>;
  /** @deprecated model permissions are enforced whenever a model declares one. */
  readonly enforcePermissions?: boolean;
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

/** Wrap one data REST spec as a Kwiva RouteDefinition. */
function syntheticRoute(
  modelName: string | undefined,
  spec: RestRouteSpec,
  appCtx?: AppContext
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
    ...(tag !== undefined
      ? { summary: `${spec.action} ${tag}`, tags: [tag] }
      : {}),
    ...(permission !== undefined ? { permission } : {}),
    handler: async (ctx) => {
      const restCtx = ctx as unknown as RestCtx;
      const res = await spec.handler({
        params: restCtx.params,
        query: restCtx.query,
        body: restCtx.body,
        access: accessOf(restCtx, appCtx),
      });
      return toResponse(res);
    },
  };
}

/** Mount data's REST specs for the given models (default: all registered). */
export function mountAutoRoutes(
  app: Elysia,
  models?: object[],
  options: AutoRouteOptions = {}
): RouteDefinition[] {
  const targets = models ?? registeredModels();
  const mounted: RouteDefinition[] = [];
  for (const model of targets) {
    const bound = boundOf(model) as { name?: string } | undefined;
    for (const spec of restRoutes(model as never)) {
      const route = syntheticRoute(bound?.name, spec, options.appCtx);
      if (options.appCtx === undefined) {
        callRoute(
          app,
          spec.method,
          spec.path,
          { detail: routeDetail(route) },
          route.handler
        );
      } else {
        mountRoutes(app, [route], options.appCtx, options.resolvers);
      }
      mounted.push(route);
    }
  }
  return mounted;
}
