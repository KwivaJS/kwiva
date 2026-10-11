// Auto-exposed model CRUD routes — mounts `@kwiva/data`'s `restRoutes()`
// specs onto Elysia (`11-server.md#model-crud-auto-routes`). Permission is
// recorded on the manifest; enforcement lands at M5.

import { Elysia } from "elysia";

import { registeredModels, restRoutes, type RestRouteSpec } from "@kwiva/data";

const METHOD = {
  GET: "get",
  POST: "post",
  PATCH: "patch",
  DELETE: "delete",
} as const;

/** Mount data's REST specs for the given models (default: all registered). */
export function mountAutoRoutes(
  app: Elysia,
  models?: object[]
): RestRouteSpec[] {
  const targets = models ?? registeredModels();
  const mounted: RestRouteSpec[] = [];
  for (const model of targets) {
    const specs = restRoutes(model as never);
    for (const spec of specs) {
      const method = METHOD[spec.method];
      const methodFn = (app as unknown as Record<string, unknown>)[method];
      if (typeof methodFn !== "function")
        throw new Error(`unsupported method: ${spec.method}`);
      (
        methodFn as (path: string, handler: (ctx: never) => unknown) => void
      ).call(app, spec.path, async (ctx: never) => {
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
      });
      mounted.push(spec);
    }
  }
  return mounted;
}
