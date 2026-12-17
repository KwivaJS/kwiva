# @kwivajs/jobs-pg-boss

Opt-in durable queue adapter for [`@kwivajs/jobs`](../jobs), backed by
Postgres. Jobs survive restarts and are shared across processes through the
database.

`@kwivajs/jobs` ships an in-process memory driver. Install this adapter when
queued work must be durable or drained by separate workers.

> **Maturity:** pre-1.0 adapter (`0.1.0`). It is optional; the framework's
> default queue is in-memory.

## Install

```bash
bun add @kwivajs/jobs-pg-boss
```

## Quick start

```ts
import { installPgBossQueue } from "@kwivajs/jobs-pg-boss";

const dispose = installPgBossQueue({
  connectionString: process.env.DATABASE_URL,
  queues: ["default", "mail"],
});

// later
await dispose();
```

`installPgBossQueue` sets this adapter as the default queue engine, starts it
eagerly and returns an async disposer that stops the engine, restores the
previous default and rethrows a failed start.

Options: a connection string (defaults to `DATABASE_URL`), the queues created
on start (`default` by default), the registered jobs by stable key, a batch size
for hydration, and an injected client for tests (injected clients are not
stopped by the disposer).

## Select it in config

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
import { installPgBossQueue } from "@kwivajs/jobs-pg-boss";

const url = process.env.DATABASE_URL;
const disposeQueue =
  url === undefined ? undefined : installPgBossQueue({ connectionString: url });
```

## Requirements

- Postgres reachable from the worker (the adapter also accepts an in-process
  embedded Postgres handle for hermetic tests).
- A database created before first start; the adapter owns its schema.
- A worker to drain queues (`kwiva queue:work` or `startWorker` from
  `@kwivajs/jobs`).

## How it fits

`@kwivajs/jobs-pg-boss` depends on `@kwivajs/jobs`. It plugs into the same
`dispatch`, worker and scheduler APIs as the memory driver; only the engine
changes. `@kwivajs/cli` exposes the queue commands, and
`@kwivajs/testing` can boot it against an embedded database.

## Documentation

- <https://kwiva.js.org>
- [Jobs and queue drivers](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#definejob)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivajobs--background-work)
