# @kwivajs/core

The Kwiva kernel: application definition, typed configuration loading, request
context, logging, errors, cache and key-value facades, the model IR, and the
shared helpers every other `@kwivajs/*` package builds on.

`@kwivajs/core` has zero framework dependencies. It is the root of the acyclic
package graph, so anything shared by two packages lives here.

## Install

```bash
bun add @kwivajs/core
```

Every Kwiva app already depends on it. Install it directly when you use the
kernel outside a full app or in a library.

## Quick start

```ts
// src/bootstrap/app.ts
import { defineApp } from "@kwivajs/core";

export const app = defineApp({ name: "my-app" });
```

`defineApp` loads `src/config/*.ts`, scans the default folders for units and
returns the application record. Discovery is folder-based: models in
`src/app/models`, controllers in `src/app/http/controllers`, pages in
`src/ui/pages`, and so on.

## What you get

### Typed configuration

Each file in `src/config/` is one section, keyed by its file name:

```ts
// src/config/app.ts
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig({
  port: env("APP_PORT", 3000),
  host: env("APP_HOST", "localhost"),
});
```

Precedence at boot is **environment > `src/config/<section>.ts` > built-in
defaults**. Env overrides follow `SECTION_KEY`: `app.port` reads `APP_PORT`.
Sections are validated at boot, and config files name env keys instead of
holding secrets.

### Context, scopes and lifecycle

The request/application context carries services, the typed logger, tenant
scope, auth scope and lifecycle records. Tenant and auth scopes are ambient via
async-local storage only — there are no globals.

### Errors and logging

`KwivaError` and its typed hierarchy (`ValidationError`, `NotFoundError`,
`ForbiddenError`, `UnauthorizedError`, `ConflictError`, `RateLimitedError`, …)
are shared by every package and mapped to HTTP statuses by `@kwivajs/http`. The
logger is structured, context-aware and available on the context.

### Cache and key-value facades

```ts
import { getCache, getKv } from "@kwivajs/core";

const cache = getCache();
const post = await cache.wrap("posts:1", () => loadPost(1), { ttl: 60_000 });

const kv = getKv();
await kv.set("feature:beta", true);
```

Both facades are process-wide singletons configured from
`src/config/cache.ts` and `src/config/kv.ts` and initialized by the boot seam.
Drivers are selected by name (`memory`, `sqlite`, `redis`, `postgres`);
credentials come from env.

### Services, modules and commands

```ts
import { defineModule, defineService } from "@kwivajs/core";

export const BillingModule = defineModule({ prefix: "/billing" });

export const InvoiceService = defineService(({ context }) => ({
  total: (id: string) => loadTotal(context, id),
}));
```

Feature modules mirror the app tree under `src/modules/<scope>/` and keep model,
policy, gate and event names globally unique while scoping controller route ids
and service keys.

```ts
import { defineCommand } from "@kwivajs/core";

export const SendInvoiceCommand = defineCommand({
  signature: "billing:send {user} {invoice?} {--Q|queue=default}",
  description: "Send an invoice",
  handle: async (ctx) => {
    // ctx.args.user, ctx.args.invoice, ctx.options.queue
    // ctx.io, ctx.input, ctx.call, ctx.callSilently
  },
});
```

Commands live in `src/app/commands/` and are discovered by `defineApp`.

## Configuration

Core owns the configuration loader itself: discovery of `src/config/*.ts`,
environment merge/override, section validation and typed access. Cache and KV
each have their own section (`cache`, `kv`), with driver names and env keys.

## How it fits

Everything depends on the kernel: `@kwivajs/http` registers the HTTP provider,
`@kwivajs/data` the database provider, `@kwivajs/auth` the sessions provider,
and the boot seam assembles them from config sections. Application code imports
`@kwivajs/core` for `defineApp`, `defineConfig`, `defineModule`,
`defineService`, `defineCommand`, `env` and the shared helpers.

Subpath exports: `@kwivajs/core/helpers`, `@kwivajs/core/collection`,
`@kwivajs/core/guards`, `@kwivajs/core/bun-native`, `@kwivajs/core/errors`,
`@kwivajs/core/html`, `@kwivajs/core/standard-schema`.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivacore--kernel)
- [Architecture overview](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/03-architecture-overview.md)
- [Feature catalog](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md)
