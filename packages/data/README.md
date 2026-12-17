# @kwivajs/data

Persistence for Kwiva: models, a fluent typed query builder, migrations,
seeders, factories and Postgres full-text search.

This is the only package that writes SQL, and its database engine is sealed
inside it. Application code talks to models and the query builder, never to a
driver.

## Install

```bash
bun add @kwivajs/data
```

## Requirements

- Bun `>= 1.4.0`.
- Postgres for production data. Without `DATABASE_URL`, an embedded
  Postgres-compatible engine runs in memory — the hermetic default for dev and
  tests.

## Quick start

```ts
import { defineModel } from "@kwivajs/data";

export const Post = defineModel((f) => ({
  id: f.id(),
  title: f.string().unique(),
  published: f.boolean().default(false),
  createdAt: f.timestamp().defaultNow(),
}));
```

Field references in callbacks use camelCase and are translated to snake_case
columns; raw snake_case column strings pass through typed.

## Query

```ts
import { Post } from "../app/models/post";

const recent = await Post.where((f) => f.published, true)
  .orderBy((f) => f.createdAt, "desc")
  .limit(10)
  .get();

const post = await Post.find(id);
const titles = await Post.pluck((f) => f.title);
```

The builder covers `where`, `orderBy`, `limit`, `get`, `first`, `find`,
`pluck`, aggregates and relations. Queries are the only data-access surface
application code touches.

## What you get

- **Models**: `defineModel` with the model IR runtime, relations, hooks, scopes
  and an additive `search` block.
- **Auto-exposed REST** for models at `/api/{plural}`, with per-model query
  allowlists (`allowedFilters`, `allowedSorts`, `allowedIncludes`,
  `allowedFields`, `maxPerPage`) enforced by the query parser.
- **Migrations**: `defineMigration`, `migrate`, `migrateStatus`, `migrateDown`,
  `migrateGenerate`, capability probes and migration phases.
- **Seeders and factories**: `defineSeeder`, `seed`, `defineFactory`.
- **Full-text search**: `.search(term, options)`, the `db.searchable(...)`
  migration op, `reindexSearch` and `searchAcross`.
- **Transactions**: `transaction`, `runInTransaction`, `onTransactionCommit`,
  `onTransactionRollback`.

## Search

```ts
const hits = await Post.search("bun typescript", {
  columns: ["title", "body"],
  limit: 20,
});
```

`db.searchable("posts", ["title", "body"], { language })` adds the stored
generated `search_vector` column and a GIN index in a migration;
`reindexSearch` rebuilds it.

## Migrations, seeders and factories

```ts
import { defineMigration, migrate } from "@kwivajs/data";

export const CreatePosts = defineMigration("create_posts", (db) => {
  db.createTable("posts", (t) => {
    t.id();
    t.string("title").unique();
    t.boolean("published").default(false);
  });
});

await migrate([CreatePosts]);
```

Migrations live in `src/database/migrations/`, seeders in
`src/database/seeders/`, factories in `src/database/factories/`. The `kwiva`
CLI drives them (`kwiva migrate`, `kwiva migrate:status`, `kwiva db:seed`).

## Transactions

```ts
import { transaction } from "@kwivajs/data";

await transaction(async (trx) => {
  await trx.insertInto("posts").values({ title: "Hello" }).execute();
});
```

## Configuration

```ts
// src/config/database.ts
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig({
  dataDir: env("DATABASE_DATA_DIR"),
  url: env("DATABASE_URL"),
  pool: { max: env("DATABASE_POOL_MAX", 10) },
});
```

Unset `DATABASE_URL` keeps the embedded engine in memory, which is what tests
use: fresh and hermetic per test file.

The same suite can run against a real PostgreSQL server:

```sh
KWIVA_TEST_DATABASE_URL=postgres://user@localhost:5432/kwiva_test bun test
```

The URL must point at a **disposable** database: each test file resets the
`public` schema.

## How it fits

`@kwivajs/data` depends on `@kwivajs/core` and `@kwivajs/events`.
`@kwivajs/http` serves its REST
routes, `@kwivajs/testing` re-exports its test lifecycle, and
`@kwivajs/workflows`, `@kwivajs/jobs` and `@kwivajs/notifications` use it for
durable state.

Subpath export: `@kwivajs/data/testing` (`setupTestDb`, `teardownTestDb`,
`truncateAll`, `registerFixtures`, `syncSchema`).

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [Database, models and migrations](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/10-database.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivadata--persistence)
