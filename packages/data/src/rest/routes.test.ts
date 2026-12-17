// REST route regressions: field→column mapping, comparison operators,
// grouped multi-values, relation-target validation, scoped metadata counts,
// and select projection.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { defineModel, boundOf } from "../model/define-model";
import {
  restBasePath,
  restRoutes,
  type RestAccess,
  type RestMethod,
} from "../rest";
import { setupTestDb, teardownTestDb, truncateAll } from "../tests/helpers";

const Owner = defineModel(
  (f) => ({ id: f.id(), name: f.string(), email: f.string() }),
  {}
);

const Widget = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    displayName: f.string().optional(),
    views: f.integer().default(0),
    status: f.enum("draft", "published").default("draft"),
    done: f.boolean().default(false),
    owner: f.belongsTo("owner").optional(),
  }),
  { timestamps: true, softDelete: true }
);

const TenantWidget = defineModel(
  (f) => ({ id: f.id(), title: f.string(), tenantId: f.uuid() }),
  { tenantField: "tenantId" }
);

const Article = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    slug: f.string(),
    secret: f.string().optional(),
    views: f.integer().default(0),
    owner: f.belongsTo("owner").optional(),
    reviewer: f.belongsTo("owner").optional(),
  }),
  {
    hidden: ["secret"],
    rest: {
      allowedFilters: ["title", "owner.name"],
      allowedSorts: ["title"],
      allowedIncludes: ["owner"],
      allowedFields: ["id", "title", "views"],
      maxPerPage: 2,
    },
  }
);

const MODELS = [
  { name: "Owner", model: Owner },
  { name: "Widget", model: Widget },
  { name: "TenantWidget", model: TenantWidget },
  { name: "Article", model: Article },
];

const TENANT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TENANT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function routeOf(model: object, method: RestMethod, path: string) {
  return restRoutes(model as never).find(
    (route) => route.method === method && route.path === path
  )!;
}

function access(overrides: RestAccess = {}): RestAccess {
  return { actor: "user-1", can: () => true, ...overrides };
}

async function list(
  model: object,
  query: Record<string, string | string[] | undefined>,
  overrides: RestAccess = {}
) {
  const name = boundOf(model)?.name ?? "";
  return routeOf(model, "GET", restBasePath(name)).handler({
    params: {},
    query,
    body: undefined,
    access: access(overrides),
  });
}

function titles(body: unknown): string[] {
  return (body as Array<{ title: string }>).map((row) => row.title).sort();
}

describe("REST list correctness", () => {
  beforeAll(async () => {
    await setupTestDb(MODELS);
  });
  beforeEach(truncateAll);
  afterAll(teardownTestDb);

  test("D-1 filters on a camelCase field through its column", async () => {
    await Widget.create({ title: "alpha", displayName: "Alpha" } as never);
    await Widget.create({ title: "beta", displayName: "Beta" } as never);
    const res = await list(Widget, { "filter.displayName": "Alpha" });
    expect(res.status).toBe(200);
    expect(titles(res.body)).toEqual(["alpha"]);
  });

  test("D-1 sorts on a camelCase field through its column", async () => {
    await Widget.create({ title: "b", displayName: "b" } as never);
    await Widget.create({ title: "a", displayName: "a" } as never);
    const res = await list(Widget, { sort: "displayName" });
    expect(res.status).toBe(200);
    expect(
      (res.body as Array<{ displayName: string }>).map((r) => r.displayName)
    ).toEqual(["a", "b"]);
  });

  test("D-1 rejects an unknown filter field", async () => {
    const res = await list(Widget, { "filter.nope": "1" });
    expect(res.status).toBe(422);
    expect((res.body as { error: string }).error).toMatch(/nope/);
  });

  test("D-2 applies gte as a comparison", async () => {
    for (const views of [1, 5, 10]) {
      await Widget.create({ title: `v${views}`, views } as never);
    }
    const res = await list(Widget, { "filter.views[gte]": "5" });
    expect(res.status).toBe(200);
    expect(
      (res.body as Array<{ views: number }>)
        .map((r) => r.views)
        .sort((a, b) => a - b)
    ).toEqual([5, 10]);
  });

  test("D-2 applies ne as a comparison", async () => {
    await Widget.create({ title: "draft", status: "draft" } as never);
    await Widget.create({ title: "pub", status: "published" } as never);
    const res = await list(Widget, { "filter.status[ne]": "draft" });
    expect(res.status).toBe(200);
    expect(titles(res.body)).toEqual(["pub"]);
  });

  test("D-3 ANDs the multi-value OR group with other filters", async () => {
    await Widget.create({ title: "A", status: "draft", done: true } as never);
    await Widget.create({
      title: "B",
      status: "published",
      done: false,
    } as never);
    await Widget.create({
      title: "C",
      status: "published",
      done: true,
    } as never);
    const res = await list(Widget, {
      "filter.done": "true",
      "filter.status": ["draft", "published"],
    });
    expect(res.status).toBe(200);
    expect(titles(res.body)).toEqual(["A", "C"]);
  });

  test("D-3 expands comma-separated equality values", async () => {
    await Widget.create({ title: "A", status: "draft", done: true } as never);
    await Widget.create({
      title: "B",
      status: "published",
      done: false,
    } as never);
    await Widget.create({
      title: "C",
      status: "published",
      done: true,
    } as never);
    const res = await list(Widget, {
      "filter.status": "draft,published",
      "filter.done": "true",
    });
    expect(res.status).toBe(200);
    expect(titles(res.body)).toEqual(["A", "C"]);
  });

  test("D-4 validates relation filters against the target model", async () => {
    const owner = await Owner.create({
      name: "Ada",
      email: "ada@example.com",
    } as never);
    await Widget.create({
      title: "owned",
      ownerId: (owner as unknown as { id: string }).id,
    } as never);
    const ok = await list(Widget, { "filter.owner.email": "ada@example.com" });
    expect(ok.status).toBe(200);
    expect((ok.body as unknown[]).length).toBe(1);
    const bad = await list(Widget, { "filter.owner.title": "owned" });
    expect(bad.status).toBe(422);
  });

  test("D-5 meta.total matches the filtered and trashed list", async () => {
    const first = await Widget.create({
      title: "p1",
      status: "published",
    } as never);
    await Widget.create({ title: "p2", status: "published" } as never);
    await Widget.create({ title: "d1", status: "draft" } as never);
    await Widget.destroy((first as unknown as { id: string }).id);

    const filtered = await list(Widget, {
      "filter.status": "published",
      meta: "1",
    });
    const body = filtered.body as { data: unknown[]; meta: { total: number } };
    expect(body.data.length).toBe(1);
    expect(body.meta.total).toBe(1);

    const trashed = await list(Widget, { withTrashed: "1", meta: "1" });
    expect((trashed.body as { meta: { total: number } }).meta.total).toBe(3);
  });

  test("D-5 meta.total honors the tenant scope", async () => {
    await TenantWidget.create({ title: "a1", tenantId: TENANT_A } as never);
    await TenantWidget.create({ title: "a2", tenantId: TENANT_A } as never);
    await TenantWidget.create({ title: "b1", tenantId: TENANT_B } as never);
    const res = await list(TenantWidget, { meta: "1" }, { tenantId: TENANT_A });
    const body = res.body as { data: unknown[]; meta: { total: number } };
    expect(body.data.length).toBe(2);
    expect(body.meta.total).toBe(2);
  });

  test("D-6 returns only the selected fields", async () => {
    await Widget.create({ title: "one", displayName: "One" } as never);
    for (const query of [{ select: "id,title" }, { fields: "id,title" }]) {
      const res = await list(Widget, query);
      expect(res.status).toBe(200);
      const row = (res.body as Array<Record<string, unknown>>)[0]!;
      expect(Object.keys(row).sort()).toEqual(["id", "title"]);
    }
  });

  test("W2-02 applies filter allowlists and rejects denied or hidden fields", async () => {
    await Article.create({
      title: "alpha",
      slug: "alpha",
      secret: "s",
    } as never);
    const ok = await list(Article, { "filter.title": "alpha" });
    expect(ok.status).toBe(200);
    expect((ok.body as unknown[]).length).toBe(1);
    for (const query of [
      { "filter.slug": "alpha" },
      { "filter.secret": "s" },
    ]) {
      const denied = await list(Article, query);
      expect(denied.status).toBe(422);
      expect(
        (denied.body as { fields?: Record<string, unknown> }).fields
      ).toBeDefined();
    }
  });

  test("W2-02 gates sorts, field selects and includes", async () => {
    await Article.create({ title: "one", slug: "one" } as never);
    for (const query of [
      { sort: "views" },
      { fields: "slug" },
      { include: "reviewer" },
    ]) {
      const denied = await list(Article, query);
      expect(denied.status).toBe(422);
    }
    const ok = await list(Article, { sort: "title", fields: "id,title" });
    expect(ok.status).toBe(200);
    const row = (ok.body as Array<Record<string, unknown>>)[0]!;
    expect(Object.keys(row).sort()).toEqual(["id", "title"]);
  });

  test("W2-02 caps perPage at the model maxPerPage", async () => {
    for (const title of ["a", "b", "c"]) {
      await Article.create({ title, slug: title } as never);
    }
    const res = await list(Article, { perPage: "50", meta: "1" });
    const body = res.body as { data: unknown[]; meta: { perPage: number } };
    expect(body.meta.perPage).toBe(2);
    expect(body.data.length).toBe(2);
    const defaults = await list(Article, { meta: "1" });
    expect((defaults.body as { meta: { perPage: number } }).meta.perPage).toBe(
      2
    );
  });

  test("W2-02 allows a declared relation include and dotted relation filter", async () => {
    const owner = await Owner.create({
      name: "Ada",
      email: "ada@example.com",
    } as never);
    await Article.create({
      title: "owned",
      slug: "owned",
      ownerId: (owner as unknown as { id: string }).id,
    } as never);

    const included = await list(Article, { include: "owner" });
    expect(included.status).toBe(200);
    const row = (included.body as Array<{ owner?: { name: string } }>)[0];
    expect(row?.owner?.name).toBe("Ada");

    const filtered = await list(Article, { "filter.owner.name": "Ada" });
    expect((filtered.body as unknown[]).length).toBe(1);
    const denied = await list(Article, {
      "filter.owner.email": "ada@example.com",
    });
    expect(denied.status).toBe(422);
  });

  test("W2-02 rejects injection-shaped query keys", async () => {
    for (const query of [
      { "filter.title; DROP TABLE articles": "x" },
      { sort: "title desc" },
      { include: "owner;--" },
      { fields: "id); DROP" },
    ]) {
      const res = await list(Article, query);
      expect(res.status).toBe(422);
    }
  });

  test("W2-02 composes field policy and access scope with client filters", async () => {
    await Widget.create({
      title: "pub",
      status: "published",
      displayName: "Pub",
    } as never);
    await Widget.create({
      title: "draft",
      status: "draft",
      displayName: "Draft",
    } as never);

    const policy = {
      fieldPolicy: {
        can: (_action: "read" | "write", field: string) =>
          field !== "displayName",
      },
    };
    for (const query of [
      { "filter.displayName": "Draft" },
      { fields: "displayName" },
    ]) {
      const denied = await list(Widget, query, policy);
      expect(denied.status).toBe(422);
    }

    const scoped = await list(
      Widget,
      { "filter.status": "draft" },
      {
        scope: (query) =>
          (query as { where(field: string, value: unknown): unknown }).where(
            "status",
            "published"
          ),
      }
    );
    expect(scoped.status).toBe(200);
    expect(titles(scoped.body)).toEqual([]);
  });

  test("W2-02 keeps tenant scope authoritative over a client filter", async () => {
    await TenantWidget.create({ title: "a1", tenantId: TENANT_A } as never);
    await TenantWidget.create({ title: "b1", tenantId: TENANT_B } as never);
    const res = await list(
      TenantWidget,
      { "filter.tenantId": TENANT_B },
      { tenantId: TENANT_A }
    );
    expect(res.status).toBe(200);
    expect((res.body as unknown[]).length).toBe(0);
  });
});
