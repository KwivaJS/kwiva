// Auto-exposed model CRUD routes — mounts `@kwiva/data`'s `restRoutes()`
// specs onto Elysia (`11-server.md#model-crud-auto-routes`). Each spec is
// wrapped as a synthetic Kwiva route so it travels the same pipeline as
// controller routes: context, middleware, bindings, authorization and the
// shared error envelope. Enforcement is opt-in via `permission` + an auth
// checker installed on the AppContext.

import { Elysia } from "elysia";

import type { AppContext, Resolver } from "@kwiva/core";
import {
  boundOf,
  registeredModels,
  restRoutes,
  type RestRouteSpec,
} from "@kwiva/data";

import {
  type HttpMethod,
  type RouteDefinition,
} from "../controller/define-controller";
import { compileAfterHandle } from "../pipeline/after-handle";
import { compileBeforeHandle, wrapHandler } from "../pipeline/before-handle";
import { callRoute } from "./dispatch";

export interface AutoRouteOptions {
  /** App kernel — required for the shared pipeline. */
  readonly appCtx?: AppContext;
  /** Per-request resolvers forwarded to the pipeline. */
  readonly resolvers?: Array<[string, Resolver]>;
  /** Add `{plural}.{action}` permissions to every auto-route. */
  readonly enforcePermissions?: boolean;
}

/** Docs-only metadata for an auto-route (no runtime Elysia schemas). */
function autoDetail(
  modelName: string | undefined,
  spec: RestRouteSpec
): Record<string, unknown> {
  const tag = spec.path
    .replace(/\/:[^/]+$/, "")
    .split("/")
    .filter((segment) => segment !== "")
    .at(-1);
  return {
    ...(modelName !== undefined
      ? { operationId: `${modelName}.${spec.action}` }
      : {}),
    ...(tag !== undefined
      ? { summary: `${spec.action} ${tag}`, tags: [tag] }
      : {}),
  };
}

/** Wrap one data REST spec as a Kwiva RouteDefinition. */
function syntheticRoute(
  modelName: string | undefined,
  spec: RestRouteSpec,
  enforcePermissions: boolean
): RouteDefinition {
  const segment = spec.path.split("/").filter(Boolean).at(0) ?? "models";
  return {
    method: spec.method.toUpperCase() as HttpMethod,
    path: spec.path,
    fullPath: spec.path,
    routeId: `${modelName ?? "Model"}.${spec.action}`,
    middleware: [],
    beforeHandle: [],
    afterHandle: [],
    ...(enforcePermissions ? { permission: `${segment}.${spec.action}` } : {}),
    handler: async (ctx) => {
      const res = await spec.handler({
        params: ctx.params,
        query: ctx.query as never,
        body: ctx.body,
      });
      return res.status === 204
        ? new Response(null, { status: 204 })
        : Response.json(res.body, { status: res.status });
    },
  };
}

/** Mount data's REST specs for the given models (default: all registered). */
export function mountAutoRoutes(
  app: Elysia,
  models?: object[],
  options: AutoRouteOptions = {}
): RestRouteSpec[] {
  const targets = models ?? registeredModels();
  const mounted: RestRouteSpec[] = [];
  for (const model of targets) {
    const bound = boundOf(model) as { name?: string } | undefined;
    const specs = restRoutes(model as never);
    for (const spec of specs) {
      const route = syntheticRoute(
        bound?.name,
        spec,
        options.enforcePermissions === true
      );
      const beforeHandle =
        options.appCtx === undefined
          ? undefined
          : compileBeforeHandle(route, options.appCtx, options.resolvers);
      const rawHandler = async (ctx: never) => {
        const c = ctx as unknown as {
          params: Record<string, string>;
          query: Record<string, unknown>;
          body: unknown;
        };
        const res = await spec.handler({
          params: c.params,
          query: c.query as never,
          body: c.body,
        });
        if (res.status === 204) return new Response(null, { status: 204 });
        return Response.json(res.body, { status: res.status });
      };
      callRoute(
        app,
        spec.method,
        spec.path,
        {
          detail: autoDetail(bound?.name, spec),
          ...(beforeHandle !== undefined ? { beforeHandle } : {}),
          ...(options.appCtx !== undefined
            ? { afterHandle: compileAfterHandle(route) }
            : {}),
        },
        options.appCtx === undefined
          ? rawHandler
          : wrapHandler(route, options.appCtx, options.resolvers)
      );
      mounted.push(spec);
    }
  }
  return mounted;
}
