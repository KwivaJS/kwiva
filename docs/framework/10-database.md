# Database

## Database setup

### Configuration

Databases are configured in `src/config/database.ts` — a plain typed section
loaded by `@kwivajs/core` (`defineDatabase` is gone; `@kwivajs/data` owns
Kysely and the driver dialects per ADR-0010):

```ts
// src/config/database.ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  driver: "pglite", // 'pglite' (dev/test, default) | 'postgres' (production)
  dataDir: "./var/pgdata", // pglite-specific: file-persisted dev database
  // postgres-specific: url, or host, port, database, username, password,
  //                    pool: { max, idleTimeout, connectionTimeout, ... }
});
```

Driver selection is config, so the same models run across both drivers. The
driver map is **Postgres-only**: `pglite` runs an embedded Postgres (zero
setup — no service to install; `dataDir` omitted gives an in-memory instance)
and `postgres` runs Bun.SQL against a real Postgres in production, taking
`DATABASE_URL` (or `PG*` env vars) when `url` is omitted. Connection pooling,
transactions, and query building are handled by `@kwivajs/data`.

### Entities

Entities are declared with `defineModel` (see `#models`). Models are
the source of truth for tables: fields, relations, indexes, and defaults are
all in one place and typed.

### Queries

Every model exposes a **fluent, typed query builder** directly on the const.
Field references come in two forms (ADR-0013 D5): typed callbacks
(`f => f.field`) reference camelCase field names and are translated by the
framework; raw **snake_case column strings** pass through untranslated and are
typed by Kysely's schema:

```ts
const Post = defineModel((f) => ({
  id: f.id(),
  title: f.string().unique(),
  published: f.boolean().default(false),
}));

// Callback — camelCase field reference
const recent = await Post.where((f) => f.published, true)
  .orderBy((f) => f.createdAt, "desc")
  .limit(10)
  .get();

// Column string — snake_case, typed by Kysely
const alsoRecent = await Post.where("published", true)
  .orderBy("created_at", "desc")
  .limit(10)
  .get();

const one = await Post.find(id);
const titles = await Post.pluck((f) => f.title);
```

Queries are the only data-access surface app code touches; raw query
access stays behind `@kwivajs/data` helpers where needed.

### Transactions

Units of work run through services (ADR-0008), which give every method a
transaction scope:

```ts
const OrdersService = defineService(({ context }) => ({
  async create(input) {
    return context.db.transaction(async () => {
      const order = await Order.create(input);
      await Payment.create({ orderId: order.id, ...input.payment });
      return order;
    });
  },
}));
```

The pattern is opt-in: read-only methods run outside a transaction, mutating
methods wrap their calls. Nested environments reuse the ambient transaction.

The outermost call can retry deadlocks and serialization failures:

```ts
await context.db.transaction(() => placeOrder(input), {
  retries: 3, // default 3; 0 disables
  backoff: { baseMs: 25, maxMs: 1_000, jitter: true },
});
```

Only SQLSTATE `40001` (serialization failure) and `40P01` (deadlock) are
retried. Each attempt runs in a fresh transaction scope, so after-commit
callbacks from a failed attempt are discarded rather than flushed by the
attempt that commits. Nested savepoints never retry; the option applies to the
root transaction only.

### Drivers and the engine boundary

SQL and driver mechanics live inside `@kwivajs/data` (ADR-0010, ADR-0009). The
only SQL compiler is Kysely; PGLite is the dev/test database and Bun.SQL the
production database, each reached through one sealed dialect file. Apps:

- choose a driver in config,
- write models and use the query builder on the framework surface,
- run migrations with `kwiva migrate`,
- inspect schema with `kwiva db:show` (drift and stub-generation source).

### Database directory

`src/database/` holds `migrations/`, `seeders/`, and `factories/`
(`project-structure.md`). Migrations are generated from models
(`#migrations-and-seeding`) and applied in order; seeders populate dev and
CI data deterministically.

## Models

### defineModel

A model is a typed entity with fields, relations, and a fluent query builder.
The const name **is** the model identity — no string name argument is needed.
Uses the entity name (no suffix). Each `defineModel` also automatically
exposes REST endpoints at `/api/{pluralized-model-name}`:

```ts
import { defineModel } from "@kwivajs/data";

const Post = defineModel((f) => ({
  id: f.id(),
  title: f.string().unique(),
  slug: f.string().optional().unique(),
  body: f.text().optional(),
  publishedAt: f.dateTime().optional(),
  views: f.integer().default(0),
  author: f.belongsTo("user").optional(),
  comments: f.hasMany("comment"),
  tags: f.manyToMany("tag"),
}));

// Auto-exposed REST endpoints (no manual controller needed):
// GET    /api/posts        → list
// GET    /api/posts/:id    → get
// POST   /api/posts        → create
// PATCH  /api/posts/:id    → update
// DELETE /api/posts/:id    → delete
```

The factory argument is a field builder (`f`). Every field returns a typed
column descriptor; chain helpers refine it.

### Casts, accessors, mutators

Column storage and app-facing values are decoupled per model option:

```ts
const Post = defineModel(
  (f) => ({
    id: f.id(),
    meta: f.text(),
    tags: f.text(),
    title: f.string(),
    publishedAt: f.dateTime().optional(),
  }),
  {
    casts: {
      meta: "json", // text column ⇄ object
      tags: "array", // text column ⇄ string[]
      publishedAt: "date",
    },
    accessors: {
      excerpt: (row) => String(row.title ?? "").slice(0, 80),
    },
    mutators: {
      title: (value) => String(value).trim(),
    },
  }
);
```

- **Casts** (`int`, `float`, `bool`, `string`, `json`, `array`, `date`,
  `dateTime`, `bigint`) apply on read (hydration) and write (before the
  compiler), and are runtime-only — the model IR is unchanged.
- **Accessors** become enumerable getters on every instance, so they appear in
  `toJSON()` without a column.
- **Mutators** run before write casts, so `Post.create({ title: '  x ' })`
  stores `x`.

### Field helpers

| Builder                                  | Field                         | Chain helpers                             |
| ---------------------------------------- | ----------------------------- | ----------------------------------------- |
| `f.id()`                                 | primary key                   | (implicitly required, indexed)            |
| `f.uuid()`                               | uuid column (FKs, tenant ids) | `.optional()`, `.default(v)`, `.unique()` |
| `f.string()`, `f.text()`                 | string columns                | `.optional()`, `.default(v)`, `.unique()` |
| `f.integer()`, `f.bigint()`, `f.float()` | numeric columns               | `.optional()`, `.default(v)`              |
| `f.boolean()`                            | boolean column                | `.optional()`, `.default(v)`              |
| `f.date()`, `f.dateTime()`, `f.time()`   | temporal columns              | `.optional()`, `.default(v)`              |
| `f.enum('draft', 'published')`           | typed enum column             | `.optional()`, `.default(v)`              |
| `f.json()`                               | JSON column                   | `.optional()`, `.default(v)`              |
| `f.belongsTo(model)`                     | many-to-one relation          | `.optional()`                             |
| `f.hasMany(model)`                       | one-to-many collection        | (exposes the inverse)                     |
| `f.manyToMany(model)`                    | many-to-many collection       | —                                         |
| `f.hasOneThrough(target, through)`       | one-to-one via a join model   | —                                         |
| `f.hasManyThrough(target, through)`      | one-to-many via a join model  | —                                         |
| `f.morphTo()`                            | polymorphic many-to-one       | —                                         |
| `f.morphMany(model, name?)`              | polymorphic collection        | —                                         |
| `f.morphToMany(model, name?)`            | polymorphic many-to-many      | —                                         |

The field builder produces the model IR, which is the additive-only contract
(ADR-0009): consumers build against `ModelDefinition` and adding a helper is
additive, while changing its shape is an ADR amendment.

### Field types on Postgres

Both drivers are Postgres, so one mapping table covers every field
(ADR-0010). Model fields are camelCase; columns are snake_case, translated by
the framework at compile time and hydration time — neither Kysely nor Bun.SQL
does case transforms.

| Field                    | Column                     | Hydrated JS type  | Notes                                         |
| ------------------------ | -------------------------- | ----------------- | --------------------------------------------- |
| `f.id()`                 | `uuid` PK                  | `string`          | framework-generated (`crypto.randomUUID`)     |
| `f.uuid()`               | `uuid`                     | `string`          | FKs, tenant ids                               |
| `f.string()`, `f.text()` | `text`                     | `string`          | length limits not yet expressed               |
| `f.integer()`            | `integer`                  | `number`          |                                               |
| `f.bigint()`             | `bigint`                   | `bigint`          | client configured `bigint: true`, normalized  |
| `f.float()`              | `double precision`         | `number`          |                                               |
| `f.boolean()`            | `boolean`                  | `boolean`         |                                               |
| `f.date()`               | `date`                     | `Date`            | driver strings normalized in the hydrator     |
| `f.time()`               | `time`                     | `string`          | `HH:MM:SS`                                    |
| `f.dateTime()`           | `timestamptz`              | `Date`            | always timezone-aware                         |
| `f.enum(...)`            | `text` + `CHECK`           | `string`          | enum values evolve via constraint rewrite     |
| `f.json()`               | `jsonb`                    | parsed value      | `JSON.parse` when the driver returns a string |
| `f.belongsTo(...)`       | `{relation}_id uuid`       | hydrated relation | FK column named after the relation            |
| `f.morphTo(...)`         | `{relation}_id` + `_type`  | hydrated relation | nullable pair recorded for polymorphism       |
| `timestamps` option      | `created_at`, `updated_at` | `Date`            | `timestamptz`, default `now()`                |
| `softDelete` option      | `deleted_at`               | `Date \| null`    | `timestamptz`, default scope filters it       |

### Relations

- **belongsTo** adds the foreign key column and a typed accessor to the parent
  entity.
- **hasMany** declares the inverse collection; it is loaded lazily and eager
  loaded on request.
- **manyToMany** manages a pivot table created alongside the model; both sides
  stay typed.
- **hasOneThrough / hasManyThrough** traverse an intermediate model
  (`f.hasManyThrough("order", "customer")`: Shop → Customer → Order). Keys
  default to `{singular_table}_id` on the through model and on the target.
- **morphTo** reads a `{relation}_type` column (the owning model's const name)
  plus `{relation}_id`, resolving heterogeneous owners per row.
- **morphMany / morphToMany** store the same pair on the child (or in a pivot
  named after the morph, e.g. `labelables`) and isolate rows by owner type.

Related entities are reachable from any loaded instance:

```ts
const post = await Post.find(id);
await post.author.load(); // resolved user
await post.comments.load(); // resolved comments
```

### Indexes and constraints

Indexes are declared on the model definition (not scattered in migrations):

```ts
const Post = defineModel((f) => ({
  id: f.id(),
  author: f.belongsTo('user'),
  title: f.string(),
  ...,
}))
  .index(['author', 'title'])      // composite index
  .unique(['author', 'slug'])      // composite unique constraint
```

The migration generator materializes them; drift checks keep the database in
line with the model.

### Hooks

Models can attach lifecycle hooks scoped to persistence operations:

```ts
const Post = defineModel((f) => ({ ... }))
  .hook('beforeCreate', async (ctx, data) => { data.slug ??= slugify(data.title) })
  .hook('afterFind',     async (ctx, rows) => { /* hydrate */ })
```

Hooks are scaffolds for app-wide concerns (audit, derivation); they live on the
model definition and run inside the ambient transaction.

### Query scopes

Reusable query conditions are declared on the model definition and become
chainable methods:

```ts
const Post = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string(),
    done: f.boolean().default(false),
    publishedAt: f.dateTime().optional(),
  }),
  {
    scopes: {
      active: (q) => q.where((f) => f.done, false),
      recent: (q) => q.where((f) => f.publishedAt, ">", weekAgo),
      unpublished: (q) => q.whereNull((f) => f.publishedAt),
    },
  }
);

// Scopes chain with the query builder
const todos = await Post.active().recent().get();
const done = await Post.active()
  .where((f) => f.done, true)
  .get();
```

### Observers and global scopes

`observe()` registers a bundle of lifecycle hooks without chaining `.hook()`:

```ts
Post.observe({
  afterCreate: async (_ctx, row) => audit("post.created", row.id),
  afterDelete: async (_ctx, row) => audit("post.deleted", row.id),
});
```

Global scopes constrain **every** query for a model — reads, counts, and
writes — and can be bypassed per query:

```ts
const Post = defineModel((f) => ({ id: f.id(), tenantId: f.uuid(), ... }), {
  globalScopes: [
    (q) => q.where((f) => f.tenantId, currentTenant()),
  ],
});

const all = await Post.withoutGlobalScopes().get();
```

Global scopes run at execution time (select/write/count paths). They are not
injected into `whereHas` sub-selects, so cross-model existence filters stay
explicit.

### Model IR and additive-only rule

The IR emitted by the field builder is exported from `@kwivajs/data` and is a
frozen additive-only contract (ADR-0009). New field helpers, scopes, or hooks
are additive; changing the core shape requires an ADR amendment before consumers
build against it.

## Query builder

### Fluent, typed queries

The model const doubles as a query builder. Field references use typed
callbacks (`f => f.field`) so TypeScript validates camelCase field names and
value types at compile time; snake_case column strings are accepted wherever a
field reference is, typed by Kysely's schema (`#queries`):

```ts
const Post = defineModel((f) => ({
  id: f.id(),
  title: f.string(),
  done: f.boolean().default(false),
  views: f.integer().default(0),
  publishedAt: f.dateTime().optional(),
}));
```

### Retrieving models

```ts
// All records
const all = await Post.all();

// Where — equality
const done = await Post.where((f) => f.done, true).get();

// Where — operator
const popular = await Post.where((f) => f.views, ">", 100).get();

// Where — array of conditions (AND)
const filtered = await Post.where([
  (f) => f.done,
  true,
  (f) => f.views,
  ">",
  100,
]).get();

// OrWhere
const mixed = await Post.where((f) => f.done, true)
  .orWhere((f) => f.title, "like", "%draft%")
  .get();

// whereIn / whereNotIn
const subset = await Post.whereIn((f) => f.id, [1, 2, 3]).get();
const rest = await Post.whereNotIn((f) => f.id, [1, 2, 3]).get();

// whereNull / whereNotNull
const nullable = await Post.whereNull((f) => f.publishedAt).get();
const nonNull = await Post.whereNotNull((f) => f.publishedAt).get();

// whereBetween
const range = await Post.whereBetween((f) => f.views, [10, 100]).get();

// whereLike (case-insensitive)
const search = await Post.whereLike((f) => f.title, "%hello%").get();

// Order, limit, offset
const page = await Post.where((f) => f.done, true)
  .orderBy((f) => f.createdAt, "desc")
  .limit(10)
  .offset(20)
  .get();

// Select (pick specific fields)
const titles = await Post.select(
  (f) => f.title,
  (f) => f.done
).get();
// titles: { title: string; done: boolean }[]

// Distinct
const unique = await Post.distinct().get();
```

### Single record retrieval

```ts
// Find by primary key
const post = await Post.find(id);
const post = await Post.findOrFail(id);

// First matching
const post = await Post.where((f) => f.done, true).first();
const post = await Post.where((f) => f.done, true).firstOrFail();

// First or create
const post = await Post.firstOrCreate(
  { title: "My Post" }, // match
  { done: false, views: 0 } // create if not found
);

// Update or create
const post = await Post.updateOrCreate(
  { title: "My Post" }, // match
  { done: true, publishedAt: now } // update or create
);
```

### Aggregates

```ts
const count = await Post.where((f) => f.done, true).count();
const maxViews = await Post.max((f) => f.views);
const totalViews = await Post.sum((f) => f.views);
const avgScore = await Post.avg((f) => f.score);
const exists = await Post.where((f) => f.done, true).exists();
```

### Column values

```ts
// Single column values
const titles = await Post.pluck((f) => f.title);
// titles: string[]

// Single value from first row
const title = await Post.where((f) => f.done, true).value((f) => f.title);
// title: string | null
```

### Chunking and streaming

```ts
// Chunk — process in batches
await Post.where((f) => f.done, false).chunk(100, (posts) => {
  for (const post of posts) {
    // post: Post
  }
});

// Lazy — streaming iterator
for await (const post of Post.where((f) => f.done, false).lazy(100)) {
  // post: Post
}

// Cursor — single model in memory at a time
for await (const post of Post.cursor()) {
  // post: Post
}

// Chunk by primary key — stable pages under concurrent writes
await Post.chunkById(100, (posts) => {
  // posts: Post[]
});
```

### Logical grouping

```ts
const results = await Post.where((f) => f.done, true)
  .where(function (q) {
    q.where((f) => f.views, ">", 100).orWhere(
      (f) => f.title,
      "like",
      "%featured%"
    );
  })
  .get();
// SQL: WHERE done = true AND (views > 100 OR title LIKE '%featured%')
```

### Eager loading

```ts
// Load relations with the query
const posts = await Post.with(
  (f) => f.author,
  (f) => f.comments
).get();

// Lazy load on instance
const post = await Post.find(id);
await post.author.load();
await post.comments.load();

// Load only what is missing
await post.loadMissing("author");
```

### Subquery where

```ts
// Compare column to subquery result
const posts = await Post.where(
  (f) => f.views,
  ">",
  function (q) {
    q.select((f) => f.views)
      .from("posts")
      .where((f) => f.done, true)
      .orderBy((f) => f.views, "desc")
      .limit(1);
  }
).get();
```

### Relation existence and counts

Correlated sub-selects answer "has / whereHas / how many" without loading the
relation:

```ts
// At least one published comment (or `>= 3`)
const commented = await Post.has("comments").get();
const popular = await Post.has("comments", ">=", 3).get();

// Filter by related rows
const byAda = await Post.whereHas("author", (q) =>
  q.where((f) => f.name, "Ada")
).get();

// Attach counts/aggregates to every row (`commentsCount`, `viewsSum`, …)
const posts = await Post.withCount("comments")
  .withAggregate("comments", "sum", "views", "viewsSum")
  .get();
```

- `has` / `orHas` / `whereHas` / `orWhereHas` / `whereDoesntHave` /
  `orWhereDoesntHave` compile to `IN (SELECT …)` (negated as `NOT IN`);
  `has(rel, op, count)` adds the aggregate comparison.
- `withCount` / `withAggregate` attach aliased columns post-hydration;
  `count`/`sum`/`avg` come back as numbers, `min`/`max` stay raw.
- `belongsTo` compares the parent `${relation}Id` field; `hasMany`/`hasOne`/
  polymorphic relations compare the parent primary key. Through relations nest
  a second sub-select. `morphTo` in an existence filter, and aggregates over
  through relations, throw — load through the concrete relations instead.

### Joins

```ts
const posts = await Post.join("authors", (f) => f.authorId, "authors.id")
  .select((f) => f.title, "authors.name as authorName")
  .get();

// Left join
const posts = await Post.leftJoin(
  "comments",
  (f) => f.id,
  "comments.postId"
).get();
```

### Updating records

```ts
// Mass update
await Post.where((f) => f.done, false).update({ done: true });

// Increment / decrement
await Post.where((f) => f.done, true).increment((f) => f.views);
await Post.where((f) => f.done, true).decrement((f) => f.points, 5);

// Instance update
const post = await Post.find(id);
post.title = "Updated";
await post.save();

// Instance shorthand
await post.update({ title: "Updated" });

// Re-read from the database (drops dirty state)
await post.refresh();

// Copy into a new unsaved instance (PK + timestamps dropped)
const copy = post.replicate();
await copy.save();

// Set / clear a belongsTo foreign key
post.associate("author", userId);
post.dissociate("author");
```

### Deleting records

```ts
// Mass delete
await Post.where((f) => f.createdAt, "<", lastWeek).delete();

// By id
await Post.destroy(id);

// Instance
const post = await Post.find(id);
await post.delete();
```

### Inserting records

```ts
// Create and return
const post = await Post.create({ title: "Hello", done: false });

// Find or build (unsaved) — then decide
const draft = await Post.firstOrNew({ title: "Hello" });
await draft.save();

// Instantiate and save
const post = new Post({ title: "Hello" });
await post.save();

// Bulk insert
await Post.insert([
  { title: "First", done: false },
  { title: "Second", done: true },
]);
```

### Dirty checking

```ts
const post = await Post.find(id);
post.title = "Changed";

post.isDirty(); // true
post.isDirty((f) => f.title); // true
post.isClean((f) => f.title); // false
post.wasChanged((f) => f.title); // true (after save)
post.getOriginal((f) => f.title); // "Original Title"
```

## Full-text search

Postgres full-text search is the v1 engine (ADR-0020, ADR-0022). Both drivers
are Postgres, so the same SQL runs in PGLite (dev/test) and Bun.SQL
(production). There is no separate index server and no new engine import: the
SQL, config validation, federated dispatch, and reindex all live in
`@kwivajs/data`, the only SQL-writing package. The former `@kwivajs/search`
package was folded into `@kwivajs/data`.

### Declaration

Search is declared on the model — additive to the frozen model IR (`IR_VERSION`
stays 1):

```ts
const Post = defineModel(
  (f) => ({ id: f.id(), title: f.string(), body: f.text().optional() }),
  {
    search: {
      fields: [
        { field: "title", weight: "A" },
        { field: "body", weight: "B" },
      ],
      language: "english", // default; Postgres regconfig literal
    },
  }
);
```

`ModelSearchOptions` is `{ fields: ModelSearchField[]; language?: string }`
from `@kwivajs/core`, with weights `"A" | "B" | "C" | "D"`. Omitting `language`
is not an error — `"english"` is materialized into the generated column.

### Migration

`kwiva make:migration` / `migrate:generate` emits a `db.searchable(...)` op
when the model declares search. The op materializes a **stored generated**
column plus a GIN index — self-healing on row updates and safe across
`pg_dump`:

```ts
defineMigration("add_posts_search", (db) => {
  db.searchable(
    "posts",
    [
      { field: "title", weight: "A" },
      { field: "body", weight: "B" },
    ],
    { language: "english" }
  );
});
// ALTER TABLE posts ADD COLUMN search_vector tsvector
//   GENERATED ALWAYS AS (...) STORED;
// CREATE INDEX ... ON posts USING GIN (search_vector);
```

### Querying with `.search()`

`Post.search(term, options?)` chains onto the typed builder:

```ts
const hits = await Post.search("graphql", {
  language: "english", // optional, defaults to the model language
  orderBy: "rank", // "rank" (default) or another orderable field
  includeRank: true, // adds searchRank: number
  includeSnippet: true, // adds headline: string
})
  .where((f) => f.published, true)
  .orderBy((f) => f.createdAt, "desc") // explicit order overrides rank
  .limit(10)
  .get();
```

Queries use `websearch_to_tsquery()` (quoted phrases and `-negation` come for
free); ranking is `ts_rank()` and snippets are `ts_headline()`. `.get()`,
`.first()`, `.count()`, and `.paginate()` work as on any builder. Tenant and
soft-delete scopes apply exactly as in normal queries — cross-tenant and
trashed rows are never matched. Searching a model with no `search` option
throws `KwivaError("SEARCH_NOT_CONFIGURED")` (HTTP 500).

### Federated search and reindex

`@kwivajs/data` exports `validateSearchConfig`, `searchAcross(models, term,
limit?)`, and the `SearchConfig` / `SearchHit` types. `searchAcross` runs the
per-model searches through `@kwivajs/data`, merges by normalized rank, and
respects each model's tenant/policy pre-filter; it never imports Kysely.
`@kwivajs/data` exports `reindexSearch`; `kwiva search:reindex [model]` rebuilds
the GIN index for one model or all searchable models. `kwiva doctor` reports a
model that declares search but lacks a `search_vector` column (drift,
non-fatal).

## Vector search (pgvector)

Vector columns are opt-in pgvector storage (ADR-0144). Both drivers are
Postgres, but PGLite does not bundle the `vector` contrib, so vector features
require the postgres driver with `CREATE EXTENSION vector`; on PGLite the
migration fails with `CAPABILITY` and `kwiva doctor` reports it.

```ts
const Doc = defineModel((f) => ({
  id: f.id(),
  title: f.string(),
  embedding: f.vector({ dimensions: 1536 }).optional(),
}));

defineMigration("add_embeddings", (db) => {
  db.extension("vector");
  db.createTableForModel(Doc);
  db.vectorIndex("docs", "embedding", { type: "hnsw", metric: "cosine" });
});

const hits = await Doc.nearest((f) => f.embedding, query, { limit: 10 }).get();
const withScore = await Doc.selectDistance((f) => f.embedding, query, {
  as: "score",
})
  .nearest((f) => f.embedding, query)
  .get();
const hybrid = await Post.search("graphql")
  .nearest((f) => f.embedding, q)
  .get();
```

Metrics: `cosine` (default, `<=>`), `l2` (`<->`), `ip` (`<#>`). HNSW and
IVFFlat indexes cap at 2,000 dimensions (pgvector's limit). Hybrid retrieval
keeps the FTS predicate as a candidate filter and fuses rankings with
reciprocal-rank fusion, `1/(60 + rank_fts) + 1/(60 + rank_vec)`; tenant and
soft-delete scopes apply, and an explicit `.orderBy()` wins. Vector fields are
never REST filters, sorts or selects, and they are omitted from REST
responses: `.selectDistance()` is the only way a distance appears in output.

## Migrations and seeding

### Migrations

Migrations are named, ordered schema changes under `src/database/migrations`
(`project-structure.md`). Generated files are produced from model definitions,
keeping schema intent in the models and repetition out of the files. The
migration builder compiles to Kysely's schema builder, so generated SQL is
dialect-correct for both drivers without dialect conditionals in the file:

```ts
// generated from Post, then editable
export default defineMigration("create_posts_table", (db) => {
  db.createTable("posts", (t) => {
    t.id().primary();
    t.addColumn("title", (c) => c.string().unique());
    t.addColumn("slug", (c) => c.string().nullable().unique());
    t.addColumn("body", (c) => c.text().nullable());
    t.addColumn("published_at", (c) => c.timestamp().nullable());
    t.addColumn("views", (c) => c.integer().default(0));
  });
  db.addComment("posts", "Blog posts and pages.");
});
```

Columns are name-first: `t.addColumn(name, (c) => c.{type}().chain())` with
types `uuid/string/text/integer/bigint/float/boolean/date/time/timestamp/
json/ulid/enum(...)` and chains `.primary()/.nullable()/.unique()/
.default(v)/.references(table)/.comment(text)` (exactly one type per
column). Shorthands: `t.id()` (uuid PK), `t.timestamps()`
(`created_at`/`updated_at`, nullable), `t.softDeletes()` (`deleted_at`,
nullable). `db.addComment(table, text)` writes `COMMENT ON TABLE`
(`down()` resets it with `IS NULL` explicitly).

Workflow:

1. Edit or add a model (or its hooks/scopes).
2. Run `kwiva make:migration` (or `kwiva migrate:generate`) to produce the
   migration from the current model IR.
3. Review the generated file, extend it by hand if the model DSL is exhausted.
4. Apply with `kwiva migrate`.

`kwiva migrate:status` reports applied and pending; `kwiva migrate:down`
rolls back the most recent batch for local iteration.

### Drift

`@kwivajs/data` keeps the schema and the models honest:

- `kwiva migrate:status` flags a pending generated change when models drift
  from applied migrations.
- `kwiva db:show` diffs the live schema against the model IR on demand.
- CI runs `kwiva migrate:status` as an extra gate so drift lands loudly, not at
  deploy time.

The diff compares model IR against **live introspection** (Kysely's catalog
reads plus framework SQL over `pg_constraint` for primary keys, uniques, and
CHECK constraints — including the CHECK constraints that back `f.enum(...)`).
Adding an enum value regenerates that constraint inside a normal transactional
migration rather than issuing `ALTER TYPE ... ADD VALUE`.

### Seeders

Seeders populate deterministic data for develop, staging, and CI:

```ts
import { defineSeeder } from "@kwivajs/data";

export default defineSeeder(({ db }) => {
  const posts = await db.upsert(
    Post,
    { slug: "hello" },
    {
      title: "Hello Kwiva",
      body: "The first post.",
    }
  );
});
```

- Run everything: `kwiva seed`.
- Run one seeder: `kwiva seed seed_posts`.
- Seeders are idempotent: they upsert by a stable key, so re-running does
  not duplicate data.

### Factories

`src/database/factories` holds factory definitions shared by seeders and tests:

```ts
import { defineFactory } from "@kwivajs/data";

export const postFactory = defineFactory(Post, (f) => ({
  title: f.sequence((n) => `Post ${n}`),
  body: f.lorem(2),
}));
```

Factories produce random-but-deterministic rows (`f.sequence`, `f.lorem`,
`f.date`), letting seeders and test suites build realistic graphs without
hand-writing fixtures.

### Test and CI data

Tests run against an isolated **in-memory PGLite** instance per test file —
no shared service, no cleanup, real Postgres semantics. Dev data lives in the
file-persisted `./var/pgdata` (WAL included, so `gitignored`).

`withApp` from `@kwivajs/testing` wires that lifecycle automatically: it boots
the app in-process, registers the discovered models, syncs the schema, and
gives the test a typed in-process client (and `server.handle` for raw
requests). Pass `db: false` for DB-less unit tests.

```ts
import { withApp } from "@kwivajs/testing";

test(
  "create a post",
  withApp(async ({ client }) => {
    await client.PostsController.create({ body: { title: "Hello" } });
    expect(await client.PostsController.list()).toHaveLength(1);
  })
);
```

Tenant-scoped requests (`app.asTenant(...)`) remain a follow-up of the tenancy
workstream; `createTestClient` takes an optional route-map override when codegen
has not run for the app under test.

`kwiva seed` on an empty database is the CI baseline: migrations first, seeds
second, feature tests third. The seed idempotence guarantee keeps parallel test
databases cheap to stand up. CI may additionally opt into a real-Postgres lane
(Bun.SQL against a service container) to exercise the production dialect;
without it, the dialect runs its integration suite only when `DATABASE_URL` is
set.

## Cache and KV

`@kwivajs/core` owns two facades over the sealed Keyv v6 engine (ADR-0019):
`cache` for tagged TTL values and `kv` for an untagged raw store. Only
`packages/core/src/store/keyv-adapter.ts` imports `keyv`/`@keyv/*`; app code
never sees Keyv types.

### Configuration

Two plain config sections (file name is the section key, ADR-0013):

```ts
// src/config/cache.ts
export default defineConfig({
  driver: "memory", // memory | file(sqlite) | redis | postgres
  prefix: "kwiva", // kwiva:{section}:{key}
  defaultTtl: 60_000, // ms; 0 = no expiry
  tags: true,
  file: { dir: "./var/cache" }, // sqlite dev persistence
});

// src/config/kv.ts
export default defineConfig({
  driver: "memory",
  namespace: "kv",
  defaultTtl: 0,
  file: { dir: "./var/kv" },
});
```

`file` aliases `sqlite`; `redis`/`postgres` are optional peers with `url`
falling back to `CACHE_URL` / `DATABASE_URL`. Absent sections fall back to
memory. Dev defaults to memory; `KWIVA_CACHE=sqlite` enables restart-persistent
caching.

### API

```ts
import { getCache, getKv } from "@kwivajs/core";
const cache = getCache();
const kv = getKv();

await cache.set("posts:1", post, { ttl: 60_000, tags: ["posts"] });
const post = await cache.wrap("posts:1", () => loadPost(1), { swr: true }); // single-flight
await cache.remember("posts:2", () => loadPost(2), { ttl: 60_000 }); // wrap alias
await cache.delete("posts:1");
await cache.invalidateTags(["posts"]); // returns purged key count

await kv.set("lock:job-1", owner, { ttl: 5_000 });
await kv.has("lock:job-1");
await kv.delete("lock:job-1");
const flags = kv.namespace("flags"); // KvView: get/set/has/delete

const lock = cache.lock("report:2026", { ttl: 30_000 });
const lease = await lock.acquire(5_000); // wait up to 5s; undefined on timeout
if (lease) {
  try {
    // work that must not overlap another holder
  } finally {
    await lease.release(); // only deletes our own lease
  }
}
```

`cache.lock` is a lease over atomic driver primitives. `acquire(waitMs?)`
resolves a handle with a `fencingToken`, `extend(ttl?)` refreshes it and
`release()` is owner-checked. The memory driver supports it fully; Keyv-backed
drivers throw `KwivaError("CAPABILITY")` because Keyv has no portable atomic
set-if-absent. Tokens are monotonic only when the driver implements atomic
`increment`; `handle.monotonic` reports which guarantee applies.

`cache.wrap` shares one factory execution across concurrent callers;
`swr: true` serves stale and refreshes in the background. `initCache` /
`initKv` build the singletons from config; `resetCache` / `resetKv` are
test-only. Session-bearing (`Set-Cookie`) responses are never cached by the
HTTP route-rule layer (`11-server.md#caching`).

### Tenant prefix

When a tenant scope is active (tenant ALS, `currentTenant()`), keys are
qualified as `{tenantId}:{prefix}:{section}:{key}` for cache and
`{namespace}:{tenantId}:{key}` for KV, with tenant ids escaped when they
contain `:`. Tag indexes carry the same tenant token, so
`invalidateTags(["posts"])` purges only the current tenant's tagged keys.
Unscoped callers keep the unprefixed form; there is no cross-tenant fallback.

### Mounts

`kv.mount(base, driver, options?)` routes keys under a prefix to a different
driver; `kv.unmount(base)` and `kv.mounts()` inspect them. The longest matching
base wins, tenant scoping applies inside the mount, and `src/config/kv.ts` can
declare mounts at boot (`mounts: { flags: { driver: "redis" } }`). Named-driver
mounts are disconnected on unmount or `resetKv()`; caller-supplied drivers are
not.

## Tenancy

Tenancy is a first-class data-access concern (`@kwivajs/data` + auth): tenant
resolution, query scoping, and per-tenant state isolation are on by design and
invisible in app code. This section is the spec; the engine machinery lives
behind the package boundary.

### Configuration

Configured in `src/config/tenancy.ts` (a `defineConfig` section — file name
is the key):

```ts
export default defineConfig({
  defaults: {
    mode: "domain", // 'domain' | 'path' | 'header' | 'fixed' | 'org' | 'none'
    tenantField: "tenantId", // model column used for scoping
    models: "*", // or ['projects', 'invoices'] — scoped models only
    cache: { scoped: true }, // tenant-prefixed cache keys
    storage: { scoped: true }, // tenant-prefixed paths
  },
});
```

### Resolution strategies

| Mode     | Resolution                  | Example                                |
| -------- | --------------------------- | -------------------------------------- |
| `domain` | subdomain → Tenant lookup   | `acme.app.dev` → tenant `acme`         |
| `path`   | first path segment          | `/t/acme/...`                          |
| `header` | `x-tenant-id` (API clients) | internal tools                         |
| `fixed`  | single configured tenant    | single-tenant app, same guarantees     |
| `org`    | auth org membership         | orgs = tenants via the auth engine     |
| `none`   | disabled                    | solo apps — scoping off, zero overhead |

Resolved once per request → `ctx.tenant` (typed: `{ id, name, ownerId }`).

### Scoping enforcement

Models opt in via `tenantField` (or globally via config `models: '*'`):

```ts
const Project = defineModel(
  (f) => ({
    id: f.id(),
    name: f.string(),
    tenantId: f.uuid(),
  }),
  {
    tenantField: "tenantId",
  }
);
```

- Every query (list/get/update/delete) auto-injects `where tenantId = ctx.tenant.id`.
- Writes stamp `tenantId` from context; client payloads cannot override it —
  the server strips the field.
- Cross-tenant reads are indistinguishable from 404s (no existence leak);
  cross-tenant write attempts return `CONFLICT` (409).
- Scoping is enforced at the SQL level in single-database (row-level) mode,
  the default. Db-per-tenant is documented for compliance-heavy cases and never
  bypasses the row check.
- Admin escape hatch: `tenant.asAdmin()` inside policies only.

### State isolation

Cache keys, storage paths, realtime topics, and queue payloads all carry the
tenant id, so instances stay interchangeable in multi-instance/edge deploys.

- Cache: `{tenantId}:{prefix}:{section}:{key}` — automatic (`#cache-and-kv`).
- Storage: `{prefix}/{tenantId}/...` — automatic (`src/config/storage.ts`,
  ADR-0018).
- Queue: payloads carry `tenantId`; workers re-hydrate tenant context before
  running handlers.
- Channels: membership policy-checked per tenant.

### The tenant model

```ts
const Tenant = defineModel(
  (f) => ({
    id: f.id(),
    name: f.string(),
    slug: f.string().unique(), // domain-mode lookup
    ownerId: f.uuid(),
    plan: f.enum("free", "pro").default("free"),
  }),
  { permission: "tenants" }
);
```

Provisioning flow (scaffolded): sign-up → create tenant + owner membership →
tenant Panel at `/panel`.

### Multi-instance correctness

- All state externalized (rows carry `tenantId`; cache keys prefixed) —
  instances are interchangeable.
- `onOneServer` schedule locks prevent per-tenant cron duplication.
- Per-tenant rate limits: `rateLimit: { per: 'tenant' }`.

### Testing

```ts
withApp(async (app) => {
  const acme = app.asTenant("acme");
  const client = createTestClient(app, { tenant: acme });
  // requests are scoped; cross-tenant asserts 404
});
```

## v1 ORM scope (frozen)

The v1 data contract is the feature set **already implemented and tested**. It
is frozen for the 1.0 release: no new ORM feature enters v1 without an ADR that
amends this section (see `engineering/v1-readiness/19-v1-feature-recommendations.md`,
R-12). Runtime-only refinements that do not change the model IR or public types
remain ordinary minor changes.

### In scope for v1

- `defineModel` with typed field helpers, casts, accessors/mutators, hooks,
  local scopes and global scopes.
- Fluent typed queries: select/where/order/join/group, pagination, chunking and
  streaming, aggregates, eager loads (`with`) and relation existence/counts
  (`has`, `whereHas`, `withCount`, `withAggregate`).
- Relations: `belongsTo`, `hasOne`, `hasMany`, `manyToMany`, through relations,
  and polymorphic `morphTo`/`morphMany`/`morphToMany` declarations.
- Migrations, seeding, factories, Postgres FTS declaration/query/reindex,
  cache/KV facades, tenancy scoping, and auto-exposed REST routes.

### Intentional limitations (not v1 bugs)

| Limitation                                                              | Decision                                                                           |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Casts are runtime-only; the IR stores field kinds, not cast functions   | Frozen IR — keep cast behavior in `@kwivajs/data`                                  |
| Global scopes are not injected into `whereHas` sub-selects              | Explicit cross-model filters stay explicit (decision log 12.17)                    |
| `morphTo` existence filters and aggregates over through relations throw | Rejected shapes never emit incorrect SQL (12.16)                                   |
| Nested `morphTo` paths are not expanded                                 | Deferred to 1.x (see [21](../../engineering/v1-readiness/21-deferred-features.md)) |
| Multi-value response headers (`Set-Cookie`) are not merged by name      | Known limitation, 1.x minor                                                        |
| No second SQL construction system; Kysely is the only compiler          | Hard rule, never in core                                                           |

### Freeze markers

The cross-package shapes in `packages/core/src/model/` (`ModelDefinition`,
`FieldDefinition`, `RelationDefinition`, `IndexDefinition`, `HookDefinition`,
`ScopeDefinition`, `ModelOptions` and search options) carry rule-7 freeze
markers: **additive changes only**. Consumers in `@kwivajs/data`, `@kwivajs/http`,
`@kwivajs/ui` and the CLI build against that contract; a rename or shape change
requires an ADR amendment, not a release patch.
