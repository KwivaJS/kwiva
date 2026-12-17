# 23 — Public API proposal

**Status:** Recommendation. The current API is the baseline; changes are marked
as additive or breaking.

## Database initialization

```ts
// src/config/database.ts (current shape, keep)
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  driver: "pglite", // "pglite" | "postgres"
  dataDir: "./var/pgdata",
  // url: process.env.DATABASE_URL,
  // pool: { max: 10, idleTimeout: 30, connectionTimeout: 10, maxLifetime: 3600 },
});
```

Additive: runtime validation with a clear error; pool options honored with a
URL.

```ts
// tests / programmatic boot (additive)
const database = createDatabase({ driver: "pglite" });
await database.close();
```

## Named connections

Current: one ambient DB or one app-owned handle. Proposal (additive):

```ts
const database = createDatabase({
  default: "primary",
  connections: {
    primary: { driver: "postgres", url: process.env.DATABASE_URL! },
    analytics: { driver: "postgres", url: process.env.ANALYTICS_URL! },
  },
});

await database.connection("analytics").select(...);
Post.on("analytics").where(...).get();
```

If named connections are not built, keep one handle and document it.

## Model definition

```ts
const Post = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string().unique(),
    slug: f.string().optional().unique(),
    body: f.text().optional(),
    publishedAt: f.dateTime().optional(),
    views: f.integer().default(0),
    author: f.belongsTo("User").optional(),
    comments: f.hasMany("Comment"),
    tags: f.manyToMany("Tag").withPivot<{ position: number }>(),
  }),
  {
    timestamps: true,
    softDelete: true,
    tenantField: "workspaceId",
    fillable: ["title", "slug", "body", "publishedAt", "authorId"],
    casts: { meta: "json" },
    hidden: ["deletedAt"],
    search: {
      fields: [
        { field: "title", weight: "A" },
        { field: "body", weight: "B" },
      ],
    },
  }
);
```

Keep this API. Do not add a third `metadata` parameter; metadata is the compiled
IR plus runtime options.

## Column configuration

Current chain helpers: `.optional()`, `.default(v)`, `.unique()`, `.indexed()`,
`.describe(text)`. Additive proposals: `.references(model, field?)`,
`.onDelete(action)` stored in the IR, `.generated()` (database default),
`.length(n)` for varchar if a `varchar` kind is added.

## Model creation

```ts
const post = await Post.create({ title: "Hello", authorId: user.id });
```

Type fix (breaking for invalid code): require fields without defaults.

```ts
const post = Post.make({ title: "Hello" }); // unsaved instance
```

Additive: `make` replaces the misleading `new Model()` constructor.

## Model retrieval

```ts
const post = await Post.find(id);
const post = await Post.findOrFail(id);
const [one] = await Post.where((f) => f.slug, slug).get();
const first = await Post.where((f) => f.publishedAt, ">", since).first();
```

## Query chaining

```ts
const page = await Post.where((f) => f.published, true)
  .whereIn((f) => f.authorId, ids)
  .with("author", (q) => q.where((f) => f.active, true))
  .withCount("comments")
  .orderBy((f) => f.createdAt, "desc")
  .limit(20)
  .offset(0)
  .get();
```

Proposed additions:

```ts
Post.query() // explicit root (alias of the const)
  .whereRaw(sql`lower(title) = ${term}`)
  .forUpdate()
  .paginate(1, 20)
  .cursorPaginate({ after, limit: 20 })
  .min((f) => f.views)
  .upsert([{ id, title }], { onConflict: ["id"], update: ["title"] });
```

Rules: builders are immutable; terminals never mutate; string refs are field
keys (raw columns require an explicit raw API).

## Updates and deletion

```ts
post.title = "New";
await post.save(); // dirty-only UPDATE

await post.update({ title: "New" }); // mass update through fillable
await post.delete(); // soft delete when enabled
await post.forceDelete();
await post.restore();

await Post.where((f) => f.spam, true).delete(); // bulk, always soft when enabled
```

## Relationships

```ts
const post = await Post.with("comments").find(id);
post.author.load();
post.tags.attach(tagId, { position: 1 });
post.tags.sync([a, b], { position: 2 });
```

Additive: loaded pivot data (`post.tags[0].pivot`), `associate`/`dissociate`
already exist, typed eager-loaded properties.

## Eager loading

```ts
Post.with("comments.author", "tags").get();
Post.with("comments", (q) => q.where((f) => f.approved, true)).get();
```

Additive: allow `orderBy`/`limit` in constraints (per-parent limits require a
window function or lateral join; document if unsupported).

## Transactions

```ts
await transaction(async (trx) => {
  const post = await Post.create({ title: "A" });
  await Comment.create({ postId: post.id, body: "B" });
});

await transaction({ isolationLevel: "serializable" }, async () => { ... });
```

Nested calls use savepoints on both drivers. `trx` is the typed transaction
handle (additive).

## Raw SQL

```ts
const rows = await db.raw<{ n: number }>`select count(*) as n from posts`;
const filtered = await Post.whereRaw(sql`published_at > ${since}`).get();
```

Raw APIs are explicitly named and accept only the `sql` tag (not arbitrary
strings) where possible.

## Migrations

```ts
export default defineMigration(
  "2026_12_10_000001_create_posts",
  async (db) => {
    db.createTableForModel(Post);
    db.addForeignKeyForModel(Post, "author", { onDelete: "cascade" });
  },
  async (db) => {
    db.dropTableForModel(Post);
  }
);
```

CLI: `kwiva migrate`, `kwiva migrate:status`, `kwiva migrate:rollback`,
`kwiva migrate:generate`, `kwiva db:show`, `kwiva seed`.

## Schema building

```ts
db.createTable("audit_logs", (t) => {
  t.id();
  t.foreignId("actor_id").nullable().constrained("users").nullOnDelete();
  t.string().default("info");
  t.json();
  t.timestamps();
});
db.createIndex("audit_logs", ["actor_id", "created_at"]);
db.afterCommit(...); // CONCURRENTLY
```

## Database-specific capabilities

```ts
db.createExtension("pg_trgm", { ifNotExists: true });
db.createPolicy("documents", "tenant_isolation", {
  for: "all",
  using: "workspace_id = current_setting('app.workspace_id')::uuid",
});
db.alterColumn("posts", "body", (c) => c.text());
```

Capabilities gate by engine version/extension and fail with a descriptive
`KwivaError`.
