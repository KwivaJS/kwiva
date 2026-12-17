# @kwivajs/jobs-pg-boss

Opt-in durable queue engine for [`@kwivajs/jobs`](../jobs), backed by
[pg-boss](https://github.com/timgit/pg-boss). Jobs survive restarts and are
shared across processes through Postgres.

`@kwivajs/jobs` ships an in-process memory driver. Install this adapter when
queued work must be durable or drained by separate workers.

## Install

```bash
bun add @kwivajs/jobs-pg-boss
```

## Usage

### Install the engine

```ts
import { installPgBossQueue } from "@kwivajs/jobs-pg-boss";

const dispose = installPgBossQueue({
  connectionString: process.env.DATABASE_URL,
  queues: ["default", "mail"],
});

// later
await dispose();
```

`installPgBossQueue` sets pg-boss as the default engine, starts it eagerly and
returns an async disposer that stops the engine, restores the previous default
and rethrows a failed start.

### Options

```ts
interface PgBossQueueOptions {
  /** Postgres connection string (defaults to DATABASE_URL). */
  connectionString?: string;
  /** Embedded PGLite instance; selects pg-boss's in-process adapter. */
  pglite?: PGliteLike;
  /** Inject a boss client (tests); injected clients are not stopped. */
  boss?: PgBossLike;
  /** Queues created on start and scanned by hydrate (default `default`). */
  queues?: readonly string[];
  /** Jobs by stable key, needed to rebuild records on hydrate/lease. */
  jobs?: Readonly<Record<string, AnyJob>>;
  /** Fetch batch size per queue during hydration (default 50). */
  batchSize?: number;
}
```

A durable engine needs `pglite`, `connectionString`, or `DATABASE_URL`.

### Select it in config

`src/config/jobs.ts` names the driver; secrets stay in env:

```ts
// src/config/jobs.ts
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig({
  driver: env("JOBS_DRIVER", "pg-boss"),
  connections: {
    default: { queue: "default" },
  },
});
```

Config describes the driver; the app installs the engine in its bootstrap
entry (production and dev server), like `examples/helpdesk-app`:

```ts
// bootstrap/server.ts
import { getPglite } from "@kwivajs/data";
import { installPgBossQueue } from "@kwivajs/jobs-pg-boss";

const url = process.env.DATABASE_URL;
const disposeQueue =
  url === undefined ? undefined : installPgBossQueue({ connectionString: url });
```

For tests, `pglite` keeps the queue hermetic and in-process:

```ts
import { PGlite } from "@electric-sql/pglite";
import { installPgBossQueue } from "@kwivajs/jobs-pg-boss";

const dispose = installPgBossQueue({ pglite: new PGlite() });
```

## Requirements

- Postgres (or PGLite) reachable from the worker.
- pg-boss owns its schema; create the database before first start.
- Run a worker (`kwiva queue:work` or `startWorker` from `@kwivajs/jobs`) to
  drain queues.

## Main exports

`installPgBossQueue`, `createPgBossQueue`, and the `PgBossLike`,
`PgBossQueue`, `PgBossQueueOptions`, `PGliteLike` types.

## Documentation

- <https://kwiva.js.org>
- [Jobs and queue drivers](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#definejob)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivajobs--background-work)
