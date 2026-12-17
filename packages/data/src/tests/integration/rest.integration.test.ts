// Auto-exposed REST endpoint specs — route shapes + handler behavior
// without an HTTP server (mounting lands with @kwivajs/http at M3).

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { restBasePath, restRoutes, type RestAccess } from "../../rest";
import { defineModel } from "../../model/define-model";
import { boundOf } from "../../model/define-model";
import { ALL_FIXTURES, Post } from "../fixtures/models";
import { setupTestDb, teardownTestDb, truncateAll } from "../helpers";

const TenantPost = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    tenantId: f.uuid(),
  }),
  { tenantField: "tenantId", permission: "posts", timestamps: true }
);

const TENANT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TENANT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const MODELS = [...ALL_FIXTURES, { name: "TenantPost", model: TenantPost }];

function routeOf(model: object, method: string, path: string) {
  return restRoutes(model as never).find(
    (route) => route.method === method && route.path === path
  )!;
}

function access(overrides: RestAccess = {}): RestAccess {
  return { actor: "user-1", can: () => true, ...overrides };
}

describe("restRoutes", () => {
  beforeAll(async () => {
    await setupTestDb(MODELS);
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
    const { bindModelName } = await import("../../model/register");
    const Hidden = defineModel((f) => ({ id: f.id() }), { routes: false });
    bindModelName("Hidden", Hidden);
    expect(restRoutes(Hidden as never)).toEqual([]);
  });

  test("handlers round-trip (list/get/create/update/remove)", async () => {
    const created = await routeOf(Post, "POST", "/api/posts").handler({
      params: {},
      query: {},
      body: { title: "REST" },
      access: access(),
    });
    expect(created.status).toBe(201);
    const id = (created.body as { id: string }).id;

    const listed = await routeOf(Post, "GET", "/api/posts").handler({
      params: {},
      query: {},
      body: undefined,
      access: access(),
    });
    expect(listed.status).toBe(200);
    expect((listed.body as unknown[]).length).toBe(1);

    const one = await routeOf(Post, "GET", "/api/posts/:id").handler({
      params: { id },
      query: {},
      body: undefined,
      access: access(),
    });
    expect(one.status).toBe(200);

    const missing = await routeOf(Post, "GET", "/api/posts/:id").handler({
      params: { id: "00000000-0000-0000-0000-000000000000" },
      query: {},
      body: undefined,
      access: access(),
    });
    expect(missing.status).toBe(404);

    const updated = await routeOf(Post, "PATCH", "/api/posts/:id").handler({
      params: { id },
      query: {},
      body: { title: "REST2" },
      access: access(),
    });
    expect(updated.status).toBe(200);
    expect((updated.body as { title: string }).title).toBe("REST2");

    const removed = await routeOf(Post, "DELETE", "/api/posts/:id").handler({
      params: { id },
      query: {},
      body: undefined,
      access: access(),
    });
    expect(removed.status).toBe(204);
    expect(boundOf(Post as object)).toBeDefined();
  });

  test("anonymous requests are rejected", async () => {
    const listed = await routeOf(Post, "GET", "/api/posts").handler({
      params: {},
      query: {},
      body: undefined,
    });
    expect(listed.status).toBe(401);
  });

  test("declared permissions are enforced through the checker", async () => {
    const path = restBasePath("TenantPost");
    const denied = await routeOf(TenantPost, "GET", path).handler({
      params: {},
      query: {},
      body: undefined,
      access: access({ tenantId: TENANT_A, can: () => false }),
    });
    expect(denied.status).toBe(403);
    const noChecker = await routeOf(TenantPost, "GET", path).handler({
      params: {},
      query: {},
      body: undefined,
      access: { actor: "user-1", tenantId: TENANT_A },
    });
    expect(noChecker.status).toBe(403);
    const allowed = await routeOf(TenantPost, "GET", path).handler({
      params: {},
      query: {},
      body: undefined,
      access: access({ tenantId: TENANT_A }),
    });
    expect(allowed.status).toBe(200);
  });

  test("tenant-scoped routes require a tenant", async () => {
    const path = restBasePath("TenantPost");
    const res = await routeOf(TenantPost, "GET", path).handler({
      params: {},
      query: {},
      body: undefined,
      access: access(),
    });
    expect(res.status).toBe(403);
    expect(restRoutes(TenantPost as never)[0]?.tenantScoped).toBe(true);
  });

  test("bodies cannot set id, tenant, timestamps, or unknown columns", async () => {
    const path = restBasePath("TenantPost");
    const fixed = "11111111-1111-1111-1111-111111111111";
    const stamp = new Date("2000-01-01T00:00:00.000Z");
    const created = await routeOf(TenantPost, "POST", path).handler({
      params: {},
      query: {},
      body: {
        id: fixed,
        tenantId: TENANT_B,
        title: "clean",
        createdAt: stamp,
        updatedAt: stamp,
        unknown: "dropped",
      },
      access: access({ tenantId: TENANT_A }),
    });
    expect(created.status).toBe(201);
    const row = created.body as {
      id: string;
      tenantId: string;
      createdAt: string;
      unknown?: string;
    };
    expect(row.id).not.toBe(fixed);
    expect(row.tenantId).toBe(TENANT_A);
    expect(new Date(row.createdAt).getTime()).not.toBe(stamp.getTime());
    expect(row.unknown).toBeUndefined();
  });

  test("PATCH cannot move a row to another id", async () => {
    const create = async (title: string) => {
      const res = await routeOf(Post, "POST", "/api/posts").handler({
        params: {},
        query: {},
        body: { title },
        access: access(),
      });
      return (res.body as { id: string }).id;
    };
    const first = await create("first");
    const second = await create("second");
    await routeOf(Post, "PATCH", "/api/posts/:id").handler({
      params: { id: first },
      query: {},
      body: { id: second, title: "moved" },
      access: access(),
    });
    const moved = await routeOf(Post, "GET", "/api/posts/:id").handler({
      params: { id: first },
      query: {},
      body: undefined,
      access: access(),
    });
    expect((moved.body as { id: string; title: string }).id).toBe(first);
    expect((moved.body as { title: string }).title).toBe("moved");
    const other = await routeOf(Post, "GET", "/api/posts/:id").handler({
      params: { id: second },
      query: {},
      body: undefined,
      access: access(),
    });
    expect((other.body as { title: string }).title).toBe("second");
  });

  test("cross-tenant access is blocked", async () => {
    const path = restBasePath("TenantPost");
    const created = await routeOf(TenantPost, "POST", path).handler({
      params: {},
      query: {},
      body: { title: "private" },
      access: access({ tenantId: TENANT_A }),
    });
    const id = (created.body as { id: string }).id;
    const otherTenant = access({ tenantId: TENANT_B });
    const got = await routeOf(TenantPost, "GET", `${path}/:id`).handler({
      params: { id },
      query: {},
      body: undefined,
      access: otherTenant,
    });
    expect(got.status).toBe(404);
    const patched = await routeOf(TenantPost, "PATCH", `${path}/:id`).handler({
      params: { id },
      query: {},
      body: { title: "hijack" },
      access: otherTenant,
    });
    expect(patched.status).toBe(404);
    const removed = await routeOf(TenantPost, "DELETE", `${path}/:id`).handler({
      params: { id },
      query: {},
      body: undefined,
      access: otherTenant,
    });
    expect(removed.status).toBe(404);
    const listed = await routeOf(TenantPost, "GET", path).handler({
      params: {},
      query: {},
      body: undefined,
      access: otherTenant,
    });
    expect(listed.body).toEqual([]);
  });

  test("deleting a missing row is 404", async () => {
    const res = await routeOf(Post, "DELETE", "/api/posts/:id").handler({
      params: { id: "00000000-0000-0000-0000-000000000000" },
      query: {},
      body: undefined,
      access: access(),
    });
    expect(res.status).toBe(404);
  });

  async function seedViews(): Promise<void> {
    for (const [title, views] of [
      ["alpha", 5],
      ["bravo", 10],
      ["charlie", 15],
    ] as const) {
      const res = await routeOf(Post, "POST", "/api/posts").handler({
        params: {},
        query: {},
        body: { title, views },
        access: access(),
      });
      expect(res.status).toBe(201);
    }
  }

  async function list(query: Record<string, string>) {
    const res = await routeOf(Post, "GET", "/api/posts").handler({
      params: {},
      query,
      body: undefined,
      access: access(),
    });
    expect(res.status).toBe(200);
    return res.body as unknown[];
  }

  test("range, in, and null filters are applied by the builder", async () => {
    await seedViews();
    expect((await list({ "filter.views[gte]": "10" })).length).toBe(2);
    expect((await list({ "filter.views[lt]": "10" })).length).toBe(1);
    expect((await list({ "filter.views[lte]": "10" })).length).toBe(2);
    expect((await list({ "filter.views[gt]": "10" })).length).toBe(1);
    expect((await list({ "filter.views[in]": "5,15" })).length).toBe(2);
    expect((await list({ "filter.slug[null]": "true" })).length).toBe(3);
    expect((await list({ "filter.title[in]": "alpha,charlie" })).length).toBe(
      2
    );
  });

  test("meta.total reflects the filtered plan, not the whole table", async () => {
    await seedViews();
    const res = await routeOf(Post, "GET", "/api/posts").handler({
      params: {},
      query: { "filter.views[gte]": "10", meta: "1", perPage: "1" },
      body: undefined,
      access: access(),
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: [{ title: "bravo" }],
      meta: { total: 2, perPage: 1, lastPage: 2, from: 1, to: 1 },
    });
    expect((res.body as { meta: object }).meta).not.toHaveProperty("limited");
  });

  test("q uses an ILIKE fallback for models without FTS", async () => {
    await seedViews();
    expect(
      (await list({ q: "BRA" })).map((row) => (row as { title: string }).title)
    ).toEqual(["bravo"]);
    expect((await list({ q: "%" })).length).toBe(0);
  });

  test("trashed rows are revealed by withTrashed without a limited flag", async () => {
    await seedViews();
    const all = await list({});
    const first = (all[0] as { id: string }).id;
    const removed = await routeOf(Post, "DELETE", "/api/posts/:id").handler({
      params: { id: first },
      query: {},
      body: undefined,
      access: access(),
    });
    expect(removed.status).toBe(204);
    expect((await list({})).length).toBe(2);
    expect((await list({ withTrashed: "1" })).length).toBe(3);
    const withMeta = await routeOf(Post, "GET", "/api/posts").handler({
      params: {},
      query: { withTrashed: "1", meta: "1" },
      body: undefined,
      access: access(),
    });
    expect(withMeta.status).toBe(200);
    expect(
      (withMeta.body as { meta: { total: number; limited?: boolean } }).meta
        .total
    ).toBe(3);
    expect(
      (withMeta.body as { meta: { limited?: boolean } }).meta.limited
    ).toBeUndefined();
  });

  test("query scope narrows the list and the meta total before pagination", async () => {
    await seedViews();
    const scoped = access({
      scope: (query) =>
        (query as { where(ref: unknown, value: unknown): unknown }).where(
          (f: Record<string, string>) => f.views,
          10
        ),
    });
    const res = await routeOf(Post, "GET", "/api/posts").handler({
      params: {},
      query: { meta: "1" },
      body: undefined,
      access: scoped,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      data: [{ title: "bravo" }],
      meta: { total: 1 },
    });
    const crafted = await routeOf(Post, "GET", "/api/posts").handler({
      params: {},
      query: { "filter.views[gte]": "0" },
      body: undefined,
      access: scoped,
    });
    expect((crafted.body as unknown[]).length).toBe(1);
  });

  test("row authorization filters pages and 404s single rows", async () => {
    await seedViews();
    const rowAccess = access({
      authorizeRow: (row) => (row as { title: string }).title !== "bravo",
    });
    const listed = await routeOf(Post, "GET", "/api/posts").handler({
      params: {},
      query: { meta: "1" },
      body: undefined,
      access: rowAccess,
    });
    expect(listed.status).toBe(200);
    expect((listed.body as { data: unknown[] }).data.length).toBe(2);
    expect((listed.body as { meta: { limited?: boolean } }).meta.limited).toBe(
      true
    );

    const rows = await list({});
    const bravo = rows.find(
      (row) => (row as { title: string }).title === "bravo"
    ) as { id: string };
    const got = await routeOf(Post, "GET", "/api/posts/:id").handler({
      params: { id: bravo.id },
      query: {},
      body: undefined,
      access: rowAccess,
    });
    expect(got.status).toBe(404);
    const patched = await routeOf(Post, "PATCH", "/api/posts/:id").handler({
      params: { id: bravo.id },
      query: {},
      body: { title: "hijack" },
      access: rowAccess,
    });
    expect(patched.status).toBe(404);
    const removed = await routeOf(Post, "DELETE", "/api/posts/:id").handler({
      params: { id: bravo.id },
      query: {},
      body: undefined,
      access: rowAccess,
    });
    expect(removed.status).toBe(404);
  });

  test("field policy filters reads and writes", async () => {
    const created = await routeOf(Post, "POST", "/api/posts").handler({
      params: {},
      query: {},
      body: { title: "secret", views: 7 },
      access: access({
        fieldPolicy: { can: (_action, field) => field !== "views" },
      }),
    });
    expect(created.status).toBe(201);
    expect(created.body).not.toHaveProperty("views");
    const got = await routeOf(Post, "GET", "/api/posts").handler({
      params: {},
      query: {},
      body: undefined,
      access: access({
        fieldPolicy: { can: (_action, field) => field !== "views" },
      }),
    });
    expect((got.body as unknown[])[0]).not.toHaveProperty("views");
  });
});
