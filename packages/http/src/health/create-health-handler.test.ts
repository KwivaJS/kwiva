// createHealthHandler: default/custom paths, controller mounting, and the
// liveness-vs-readiness split.

import { describe, expect, test } from "bun:test";

import type { RouteHandler } from "../controller/define-controller";
import { createHealthHandler } from "./create-health-handler";

describe("createHealthHandler", () => {
  test("defaults to /health, /health/live, /health/ready", () => {
    const handler = createHealthHandler({ checks: {} });
    expect(handler.path).toBe("/health");
    expect(handler.livePath).toBe("/health/live");
    expect(handler.readyPath).toBe("/health/ready");
    expect(handler.routes.map((route) => route.path)).toEqual([
      "/health",
      "/health/live",
      "/health/ready",
    ]);
  });

  test("honours custom paths and collapses duplicate routes", () => {
    const handler = createHealthHandler({
      checks: {},
      path: "/status",
      livePath: "/status",
      readyPath: "/status/ready",
    });
    expect(handler.routes.map((route) => route.path)).toEqual([
      "/status",
      "/status/ready",
    ]);
  });

  test("mount registers every route on a controller builder", () => {
    const mounted: Array<{ path: string; handler: RouteHandler }> = [];
    const api = {
      get(path: string, handler: RouteHandler) {
        mounted.push({ path, handler });
      },
    };
    const handler = createHealthHandler({ checks: { db: () => true } });
    handler.mount(api);
    expect(mounted.map((entry) => entry.path)).toEqual([
      "/health",
      "/health/live",
      "/health/ready",
    ]);
  });

  test("live never runs checks; ready reports them", async () => {
    let calls = 0;
    const handler = createHealthHandler({
      checks: {
        db: () => {
          calls += 1;
          return false;
        },
      },
    });
    expect(handler.live().status).toBe(200);
    expect(calls).toBe(0);
    const ready = await handler.ready();
    expect(calls).toBe(1);
    expect(ready.status).toBe(503);
  });

  test("routes serve their own response (ready runs checks)", async () => {
    let calls = 0;
    const handler = createHealthHandler({
      checks: {
        db: () => {
          calls += 1;
          return true;
        },
      },
    });
    const live = handler.routes[0];
    const ready = handler.routes[2];
    expect(live).toBeDefined();
    expect(ready).toBeDefined();
    const liveResponse = (await live!.handler({} as never)) as Response;
    expect(liveResponse.status).toBe(200);
    expect(calls).toBe(0);
    const readyResponse = (await ready!.handler({} as never)) as Response;
    expect(readyResponse.status).toBe(200);
    expect(calls).toBe(1);
  });
});
