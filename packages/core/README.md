# @kwivajs/core

The Kwiva kernel: application definition, configuration loading, context,
logging, typed errors, cache/KV facades, the model IR, and the shared helpers
every other `@kwivajs/*` package builds on.

`@kwivajs/core` has **zero framework dependencies** — it is the root of the
acyclic package graph.

## Install

```bash
bun add @kwivajs/core
```

## What it owns

- `defineApp` and unit discovery from default folders.
- `defineConfig`, `loadConfig`, `ConfigDefinition`, env merge/override and
  section validation for `src/config/*.ts`.
- The request/application context, tenant scope, auth scope and lifecycle
  records.
- `KwivaError` and the typed error hierarchy used across the framework.
- The logger (evlog-backed) and the `logger` wrapper.
- Cache and KV facades over the sealed Keyv v6 engine.
- The model IR consumed by `@kwivajs/data`, `@kwivajs/ui`, `@kwivajs/mcp` and the
  CLI.
- Framework primitives: `defineModule`, `defineService`, `defineCommand`,
  `Collection`, `env`, `retry`, `tap`, `dataGet`/`dataSet`, `escapeHtml`, and
  the Standard Schema reader.

Engines are sealed here too: `keyv` and `@keyv/*` are imported only by the
store adapter inside this package.

## Usage

### Define the application

```ts
// src/bootstrap/app.ts
import { defineApp } from "@kwivajs/core";

export const app = defineApp({ name: "my-app" });
```

`defineApp` returns the application record; discovery scans the default folders
(models, controllers, middleware, policies, jobs, events, mail, pages, MCP
tools, workflows, commands, modules) when the app boots.

### Declare a config section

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
defaults**. Env overrides follow `SECTION_KEY`: `app.port` → `APP_PORT`.
Secrets are named by env key, never stored in config files.

### Cache and KV

```ts
import { getCache, getKv } from "@kwivajs/core";

const cache = getCache();
const post = await cache.wrap("posts:1", () => loadPost(1), { ttl: 60_000 });

const kv = getKv();
await kv.set("feature:beta", true);
```

Both facades are process-wide singletons configured from `src/config/cache.ts`
and `src/config/kv.ts` and initialized by the boot seam. Drivers are selected
by name (`memory`, `sqlite`, `redis`, `postgres`); credentials come from env.

### Services and modules

```ts
import { defineModule, defineService } from "@kwivajs/core";

export const BillingModule = defineModule({ prefix: "/billing" });

export const InvoiceService = defineService(({ context }) => ({
  total: (id: string) => loadTotal(context, id),
}));
```

Feature modules mirror the app tree under `src/modules/<scope>/` and keep
model, policy, gate and event names globally unique while scoping controller
route ids and service keys.

### Commands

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

## Main exports

`defineApp`, `defineConfig`, `loadConfig`, `createKernel`, `createContext`,
`createLogger`, `logger`, `KwivaError`, `ValidationError`, `NotFoundError`,
`ForbiddenError`, `UnauthorizedError`, `ConflictError`, `RateLimitedError`,
`getCache`/`initCache`/`resetCache`, `getKv`/`initKv`/`resetKv`,
`defineModule`, `defineService`, `defineCommand`, `Collection`, `collect`,
`env`, `blank`, `filled`, `retry`, `tap`, `dataGet`/`dataSet`, `escapeHtml`,
`validateStandard`, and the context/tenant/auth scope helpers.

Subpath exports: `@kwivajs/core/helpers`, `@kwivajs/core/collection`,
`@kwivajs/core/guards`, `@kwivajs/core/bun-native`, `@kwivajs/core/errors`,
`@kwivajs/core/html`, `@kwivajs/core/standard-schema`.

## Documentation

- <https://kwiva.js.org>
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivacore--kernel)
- [Configuration and discovery](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/03-architecture-overview.md)
- [Feature catalog](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md)
