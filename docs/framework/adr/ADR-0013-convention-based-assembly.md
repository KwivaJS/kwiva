---
title: ADR-0013 — Convention-based assembly and config-only configuration
status: Accepted — amended by ADR-0014 (2026-10-02)
date: 2026-10-01
scope: @kwivajs/core, @kwivajs/client, @kwivajs/ui, @kwivajs/data, @kwivajs/auth

> **Packaging note (2026-10-05):** the standalone `@kwivajs/config` package was
> merged into `@kwivajs/core` during M1 implementation (packaging
> consolidation — `loadConfig` now lives in core's `config/` domain). No
> behavior, surface, or discovery rule changes; read `@kwivajs/config` below
> as `@kwivajs/core`.
---

# ADR-0013 — Convention-based assembly and config-only configuration

## Context

The surface grew by accretion: `defineApp` took eight registration arrays plus a
`providers` record, `kwiva.config.ts` wrapped config sections in factories
(`defineDatabase`, `defineAuth`, `defineClient`), layouts were a construct that
pages had to name, and commands were a config array. Every one of these is a
place where the developer restates information the framework can derive from
the folder it already documents (`project-structure.md`). The result is a
larger teachable surface, more imports in `bootstrap/app.ts`, and four
constructs whose only job is to hold options.

This ADR supersedes ADR-0006 (the `defineClient` factory) and amends ADR-0009
(the construct registry), ADR-0011 (one stale surface mention), and ADR-0012
(client ownership).

## Decision

### D1 — Config-only configuration, one file per section

`defineDatabase`, `defineAuth`, and `defineClient` are removed as factories.
Configuration lives in **`src/config/`**, one file per section, **each file
calling `defineConfig()`** and exporting its own section object:

```ts
// src/config/app.ts
import { defineConfig } from "@kwivajs/core";
export default defineConfig({ port: 3000, url: "http://localhost:3000" });

// src/config/database.ts
import { defineConfig } from "@kwivajs/core";
export default defineConfig({ driver: "pglite", dataDir: "./var/pgdata" });

// src/config/auth.ts
import { defineConfig } from "@kwivajs/core";
export default defineConfig({ providers: { email: true } });

// src/config/logger.ts
import { defineConfig } from "@kwivajs/core";
export default defineConfig({ level: "info", sink: "console" });

// src/config/client.ts
import { defineConfig } from "@kwivajs/core";
export default defineConfig({ baseUrl: "http://localhost:3000" });
```

The file name **is** the section key (`database.ts` → `config.database`).
`@kwivajs/config` discovers `src/config/*.ts`, merges, env-overrides, and
validates each section against the type its owning package exports
(`DatabaseConfig`, `AuthConfig`, `ClientConfig`, …). The root
`kwiva.config.ts` file is retired. Merge precedence: environment >
`src/config/<section>.ts` > built-in defaults. The app name is not config —
it is passed at assembly: `defineApp({ name })`.

### D2 — One client, built from config

`@kwivajs/client` exports a **singleton** `client` built from the `client`
config section, plus the data hooks as direct exports:

```ts
import {
  client,
  useList,
  useResource,
  useMutation,
  useInfiniteList,
  invalidate,
  useWsSubscription,
  useConnectionState,
} from "@kwivajs/client";

const post = await client.PostsController.get({ params: { id } });
const posts = useList("PostsController.list", { query: { page: 1 } });
```

Direct calls keep per-call option overrides. WebSocket hooks take no `client`
argument; the `rpc` a subscription callback receives is the singleton.
Consequence: one client per app — constructing an alternate client (e.g. in
tests) is not supported; tests override via config/env instead.

### D3 — Layouts are a folder convention

`defineLayout` is removed. Layouts are plain React components in
`src/ui/layouts/`:

- `src/ui/layouts/root.tsx` wraps **every** page.
- A path-mirrored file scopes its subtree: `layouts/admin.tsx` wraps
  `/admin/**`; `layouts/admin/users.tsx` wraps `/admin/users/**`.
- The deepest path match wraps the page first; ancestors compose outward.
- Pages never name a layout. Discovered pages derive their route from the
  file path (`ADR-0014`); additive pages may pass an explicit path, which
  wins when present: `definePage({ load, render })` | `definePage(path, { load, render })`.

The renderer injects render context (`session`, `ctx`) as props alongside
`children`.

### D4 — `defineApp` discovers; arrays are additive; providers derive

```ts
export const app = defineApp({ name: "kwiva-app" });
```

`@kwivajs/config` loads `src/config/*.ts` itself — `defineApp` takes no
`config` argument. `defineApp` scans the default folders:

| Folder                     | Unit        |
| -------------------------- | ----------- |
| `src/app/models`           | models      |
| `src/app/services`         | services    |
| `src/app/http/controllers` | controllers |
| `src/app/http/middleware`  | middleware  |
| `src/app/policies`         | policies    |
| `src/app/jobs`             | jobs        |
| `src/app/events`           | events      |
| `src/app/listeners`        | listeners   |
| `src/app/tasks`            | tasks       |
| `src/app/commands`         | commands    |
| `src/ui/pages`             | pages       |

Explicit arrays (`controllers?`, `models?`, …) remain and are **additive** —
they register units that live outside the app tree (for example a controller
shipped by a package). A unit referenced twice registers once; identity is the
const name.

Listeners are discovered like other units but are not self-subscribing:
`defineListener` exposes an internal `attach` seam that the host calls after
the app context is ready (ADR-0132). `providers` is removed from
`AppDefinition`. Providers derive from config
sections: a `database` section present registers the data provider; an `auth`
section present registers the sessions provider; other providers follow the
same section-present rule. Commands are no longer a `commands: [...]` array —
they are discovered from `src/app/commands/`.

### D5 — Field references accept snake_case column strings

The query builder accepts raw column strings typed by Kysely's schema, as an
additive alternative to the camelCase field-ref callbacks:

```ts
await Post.where("published_at", ">", weekAgo).get(); // column string, Kysely-typed
await Post.where((f) => f.publishedAt, ">", weekAgo).get(); // field-ref callback, translated
```

Strings are stored column names and pass through untranslated; callbacks are
field references and are translated camelCase → snake_case. Callbacks remain
the primary documented form; strings exist for parity with Kysely's own
vocabulary.

## Rationale

- The scaffold already documents the folders; registration arrays repeated
  what discovery can see, and `bootstrap/app.ts` was a list of imports with
  no decisions in it.
- Configuration options held in factories added a construct (`defineX` +
  `make:` generator + registration) for what is data; typed plain sections
  are validated at load time either way.
- A single config-built client removes a call-site parameter from every hook
  and one factory from the teachable surface, at the cost of one client per
  app — a trade apps actually make (the per-app client is the app's own).
- Kysely's schema typing makes column strings as safe as the callbacks for
  users who prefer Kysely's vocabulary; keeping both costs one paragraph.

## Consequences

- `kwiva make:client` and `kwiva make:layout` generators are dropped (no
  factory to generate). The definition of done for a new construct (ADR-0009)
  keeps its remaining steps; registration step means _discovered from its
  default folder_ unless the unit lives outside the app tree.
- ADR-0006 is superseded: the `defineClient` factory and its per-call
  construction examples no longer exist.
- ADR-0012 is amended: `@kwivajs/client` still owns the Eden Treaty and
  TanStack Query engines and the hook surface, but the entry point is the
  config-built `client` singleton, not a `defineClient` factory.
- ADR-0009's factory list drops `defineClient`; the factory count across the
  docset drops by four (`defineDatabase`, `defineAuth`, `defineLayout`,
  `defineClient`).
- Tests can no longer construct alternate clients; they configure one through
  env-backed config sections.
- The number of files a scaffold ships grows by `src/config/*` and
  `src/app/commands/` while `bootstrap/app.ts` shrinks to two lines.
