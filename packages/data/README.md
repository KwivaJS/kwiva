# @kwivajs/data

Persistence for Kwiva: models, a fluent typed query builder, migrations,
seeders, factories and Postgres full-text search.

Kysely, PGLite and Bun's `SQL` are sealed inside this package — it is the only
package that writes SQL. Application code talks to models and the query
builder, never to a driver.

## Install

```bash
bun add @kwivajs/data
```

## What it owns

- `defineModel` and the model IR runtime, including relations, hooks, scopes
  and the additive `search` block.
- The fluent query builder (`where`, `orderBy`, `limit`, `get`, `first`,
  `find`, `pluck`, aggregates, relations).
- Auto-exposed REST routes for models at `/api/{plural}`.
- `defineMigration`, `migrate`, `migrateStatus`, `migrateDown`,
  `migrateGenerate`, capability probes and migration phases.
- `defineSeeder`, `seed`, `defineFactory`.
- Postgres full-text search: `.search(term, options)`, `db.searchable(...)`,
  `reindexSearch`, `searchAcross`.
- `DatabaseConfig` for `src/config/database.ts`, with PGLite as the hermetic
  default and real Postgres via `DATABASE_URL`.
- Transactions: `transaction`, `runInTransaction`, `onTransactionCommit`,
  `onTransactionRollback`.

## Usage

### Model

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
columns; raw snake_case column strings pass through typed by Kysely.

### Queries

```ts
import { Post } from "../app/models/post";

const recent = await Post.where((f) => f.published, true)
  .orderBy((f) => f.createdAt, "desc")
  .limit(10)
  .get();

const post = await Post.find(id);
const titles = await Post.pluck((f) => f.title);

// Same query with raw column names:
const alsoRecent = await Post.where("published", true)
  .orderBy("created_at", "desc")
  .limit(10)
  .get();
```

Queries are the only data-access surface application code touches.

### Search

```ts
const hits = await Post.search("bun typescript", {
  columns: ["title", "body"],
  limit: 20,
});
```

`db.searchable("posts", ["title", "body"], { language })` adds the stored
generated `search_vector` column and GIN index in a migration;
`reindexSearch` rebuilds it.

### Migrations, seeders, factories

```ts
import { defineMigration, defineSeeder, migrate, seed } from "@kwivajs/data";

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

### Transactions

```ts
import { runInTransaction, transaction } from "@kwivajs/data";

await transaction(async (trx) => {
  await trx.insertInto("posts").values({ title: "Hello" }).execute();
});
```

## Configuration

```ts
// src/config/database.ts
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig({
  driver: env("DATABASE_DRIVER", "pglite"),
  dataDir: env("DATABASE_DATA_DIR"),
  url: env("DATABASE_URL"),
  pool: { max: env("DATABASE_POOL_MAX", 10) },
});
```

Unset `DATABASE_URL` keeps PGLite in memory, which is what tests use: fresh and
hermetic per test file.

The same suite can run against a real PostgreSQL server through the production
Bun SQL driver:

```sh
KWIVA_TEST_DATABASE_URL=postgres://user@localhost:5432/kwiva_test bun test
```

The URL must point at a **disposable** database: each test file resets the
`public` schema. CI runs both lanes (PGlite and the Postgres service).

## Main exports

`defineModel`, `defineMigration`, `defineSeeder`, `defineFactory`, `migrate`,
`migrateStatus`, `migrateDown`, `migrateGenerate`, `seed`, `searchAcross`,
`reindexSearch`, `db`, `getDb`, `getKysely`, `getPglite`, `transaction`,
`upsert`, `createRepository`, `QueryBuilder`, `restRoutes`, `restBasePath`,
`validateSearchConfig`, `configureDatabase`, `closeDatabase`,
`registeredModels`, `probeCapabilities`, `requireCapability`.

Subpath export: `@kwivajs/data/testing` (`setupTestDb`, `teardownTestDb`,
`truncateAll`, `registerFixtures`, `syncSchema`).

## Documentation

- <https://kwiva.js.org>
- [Database, models and migrations](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/10-database.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivadata--persistence)
