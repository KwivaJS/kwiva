// Auto-exposed model CRUD routes — mounts `@kwiva/data`'s `restRoutes()`
// specs onto Elysia (`11-server.md#model-crud-auto-routes`). Permission is
// recorded on the manifest; enforcement lands at M5.

import { Elysia } from "elysia";

import {
  boundOf,
  registeredModels,
  restRoutes,
  type RestRouteSpec,
} from "@kwiva/data";

import { callRoute } from "./dispatch";

/**
 * Docs-only metadata for an auto-route (no runtime schemas — the spec
 * handler validates itself; Elysia never does).
 */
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

/** Mount data's REST specs for the given models (default: all registered). */
export function mountAutoRoutes(
  app: Elysia,
  models?: object[]
): RestRouteSpec[] {
  const targets = models ?? registeredModels();
  const mounted: RestRouteSpec[] = [];
  for (const model of targets) {
    const bound = boundOf(model) as { name?: string } | undefined;
    const specs = restRoutes(model as never);
    for (const spec of specs) {
      callRoute(
        app,
        spec.method,
        spec.path,
        { detail: autoDetail(bound?.name, spec) },
        async (ctx: never) => {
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
        }
      );
      mounted.push(spec);
    }
  }
  return mounted;
}
