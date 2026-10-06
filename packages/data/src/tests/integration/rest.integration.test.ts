// Auto-exposed REST endpoint specs — route shapes + handler behavior
// without an HTTP server (mounting lands with @kwiva/http at M3).

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { restRoutes } from "../../rest";
import { boundOf } from "../../model/define-model";
import { ALL_FIXTURES, Post } from "../fixtures/models";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

describe("restRoutes", () => {
  beforeAll(async () => {
    await setupTestDb([...ALL_FIXTURES]);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("emits the five routes at /api/posts", () => {
    const routes = restRoutes(Post as never);
    expect(routes.map((r) => `${r.method} ${r.path}`)).toEqual([
      "GET /api/posts",
      "GET /api/posts/:id",
      "POST /api/posts",
      "PATCH /api/posts/:id",
      "DELETE /api/posts/:id",
    ]);
  });

  test("routes: false emits nothing", async () => {
    const { defineModel } = await import("../../model/define-model");
    const { registerModel } = await import("../../model/register");
    const Hidden = defineModel((f) => ({ id: f.id() }), { routes: false });
    registerModel("Hidden", Hidden);
    expect(restRoutes(Hidden as never)).toEqual([]);
  });

  test("handlers round-trip (list/get/create/update/remove)", async () => {
    const routes = restRoutes(Post as never);
    const by = (method: string, path: string) =>
      routes.find((r) => r.method === method && r.path === path)!;
    const created = await by("POST", "/api/posts").handler({
      params: {},
      query: {},
      body: { title: "REST" },
    });
    expect(created.status).toBe(201);
    const id = (created.body as { id: string }).id;

    const listed = await by("GET", "/api/posts").handler({
      params: {},
      query: {},
      body: undefined,
    });
    expect(listed.status).toBe(200);
    expect((listed.body as unknown[]).length).toBe(1);

    const one = await by("GET", "/api/posts/:id").handler({
      params: { id },
      query: {},
      body: undefined,
    });
    expect(one.status).toBe(200);

    const missing = await by("GET", "/api/posts/:id").handler({
      params: { id: "00000000-0000-0000-0000-000000000000" },
      query: {},
      body: undefined,
    });
    expect(missing.status).toBe(404);

    const updated = await by("PATCH", "/api/posts/:id").handler({
      params: { id },
      query: {},
      body: { title: "REST2" },
    });
    expect(updated.status).toBe(200);
    expect((updated.body as { title: string }).title).toBe("REST2");

    const removed = await by("DELETE", "/api/posts/:id").handler({
      params: { id },
      query: {},
      body: undefined,
    });
    expect([200, 204]).toContain(removed.status);
    expect(boundOf(Post as object)).toBeDefined();
  });
});
