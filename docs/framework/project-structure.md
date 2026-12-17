# Project structure

The application layout every `kwiva create` scaffold emits and every example
follows (ADR-0008). A new construct has one home; generators and the docset
agree on all of them. Folders are not just organizational — `defineApp` and
`@kwivajs/core` discover units from them (ADR-0013).

## Scaffold tree

```
kwiva-app/
├── bootstrap/
│   └── app.ts                   # defineApp — the wiring point (two lines)
├── src/
│   ├── config/                  # defineConfig — one file per section (ADR-0013)
│   │   ├── app.ts               #   port, url, env
│   │   ├── database.ts          #   driver, url/dataDir, pool
│   │   ├── auth.ts              #   providers, session
│   │   ├── client.ts            #   baseUrl, headers, websocket
│   │   ├── cache.ts             #   driver, prefix, defaultTtl, tags
│   │   ├── kv.ts                #   driver, namespace, defaultTtl
│   │   ├── storage.ts           #   default disk, disks, tenant prefix
│   │   ├── search.ts            #   engine: "postgres", language
│   │   ├── mcp.ts               #   route, transport, auth, models, readOnly
│   │   ├── panel.ts             #   basePath, mode, features, abilities, views
│   │   └── logger.ts            #   level, sink
│   ├── app/
│   │   ├── models/              # defineModel declarations (one per entity)
│   │   ├── services/            # defineService declarations (business logic)
│   │   ├── http/
│   │   │   ├── controllers/     # defineController declarations (routes)
│   │   │   ├── contracts/       # defineContract declarations (request/response)
│   │   │   └── middleware/      # defineMiddleware declarations
│   │   ├── policies/            # definePolicy declarations (authorization)
│   │   ├── jobs/                # defineJob declarations (queued work)
│   │   ├── events/              # defineEvent declarations (domain events)
│   │   ├── listeners/           # defineListener declarations (make:listener)
│   │   ├── tasks/               # defineTask declarations (scheduled/console)
│   │   ├── workflows/           # defineWorkflow declarations (durable; Workflow suffix)
│   │   ├── commands/            # defineCommand declarations (CLI commands)
│   │   ├── mcp/
│   │   │   └── tools/           # defineMcpTool declarations (Tool suffix)
│   │   ├── panel/               # definePanel* declarations (proposed M12)
│   │   │   ├── panels/          #   definePanel
│   │   │   ├── resources/       #   definePanelResource
│   │   │   ├── relations/       #   definePanelRelationManager
│   │   │   ├── pages/           #   definePanelPage
│   │   │   ├── widgets/         #   definePanelWidget
│   │   │   ├── actions/         #   definePanelAction
│   │   │   ├── fields/          #   definePanelField
│   │   │   ├── filters/         #   definePanelFilter
│   │   │   ├── lenses/          #   definePanelLens
│   │   │   ├── metrics/         #   definePanelMetric
│   │   │   ├── notifications/   #   definePanelNotification
│   │   │   ├── tools/           #   definePanelTool
│   │   │   ├── views/           #   definePanelView (no calendar)
│   │   │   ├── charts/          #   definePanelChart
│   │   │   ├── stats/           #   definePanelStat
│   │   │   ├── imports/         #   definePanelImport
│   │   │   ├── exports/         #   definePanelExport
│   │   │   └── commands/        #   definePanelCommand
│   │   └── mail/                # defineMail declarations (imported, not discovered)
│   ├── ui/
│   │   ├── pages/               # definePage declarations; file path = route (ADR-0014)
│   │   │   └── panel/           #   generated Panel pages (gitignored, watch-ignored)
│   │   ├── layouts/             # plain layout components (root.tsx + path-mirrored)
│   │   │   └── panel/           #   app-owned Panel shell layout
│   │   └── components/          # app-local ui-kit overrides from `kwiva ui:add`
│   ├── modules/                 # feature modules (ADR-0108): folder = scope
│   │   └── <scope>/
│   │       ├── module.ts        #   defineModule (prefix, enabled, context bags)
│   │       ├── config.ts        #   optional; merged under config.modules.<scope>
│   │       ├── models/ services/ policies/ jobs/ events/ listeners/
│   │       ├── tasks/ commands/ workflows/
│   │       ├── http/{controllers,middleware,contracts}/
│   │       ├── mcp/tools/ ui/pages/
│   │       └── database/{migrations,seeders,factories}/
│   ├── .kwiva/                  # generated: route-tree types, runtimes (gitignored)
│   │   ├── types/panel.manifest.gen.ts
│   │   └── types/panel.server.gen.ts
│   └── database/
│       ├── migrations/          # defineMigration files (generated + manual)
│       ├── seeders/             # defineSeeder files
│       └── factories/           # model factories for seeders and tests
├── storage/                     # local disk files from src/config/storage.ts (gitignored)
├── test/                        # withApp tests (in-process HTTP helpers)
├── .env.example                 # env keys referenced by src/config/*
├── tsconfig.json                # standalone strict config (bun conditions, `#/*` → src/*)
└── package.json                 # private app, pinned @kwivajs/* dependencies
```

`kwiva new` creates this tree. `bootstrap/app.ts` is the only composition
file: `defineApp` declares units, modules and boot capabilities (migrations,
auth policies, MCP tools, page middleware), and `kwiva dev` / `kwiva serve`
apply them through the shared boot seam with coordinated shutdown. The
generated first test boots the app through `withApp` and calls `http.get("/")`
without opening a port.

The scaffold `tsconfig.json` maps `#/*` to `src/*`, so app code imports its
own modules as `#/app/...`, `#/modules/...` or `#/ui/...` instead of deep `../`
chains. Sibling imports (`./contracts`) stay relative. The same `#/*` entry is
declared in `package.json#imports`, which Bun and Node resolve at runtime; Bun,
`bun test`, `tsc` and `kwiva build` all agree on it.

## bootstrap/app.ts

The only wiring file (ADR-0008) — and it wires nothing explicitly: `defineApp`
discovers models, services, controllers, middleware, policies, jobs, events,
tasks, commands, MCP tools, Panel descriptors, health checks, notifications,
and pages from their default
folders, and `@kwivajs/core`
loads `src/config/*.ts` itself (ADR-0013).

```ts
import { defineApp } from "@kwivajs/core";

export const app = defineApp({ name: "kwiva-app" });
```

Providers are not passed: they derive from config sections — a `database`
section registers the data provider, an `auth` section registers the sessions
provider. Explicit arrays (`controllers: [...]`, …) exist only to register
units that live **outside** the app tree (for example a controller shipped by
a package); they are additive, never a replacement for discovery.

## src/config/

Typed configuration, one file per section, each file calling `defineConfig()`.
`@kwivajs/core` discovers `src/config/*.ts`, merges the exported sections,
applies env overrides, and validates against the types the owning packages
export (`DatabaseConfig`, `AuthConfig`, `ClientConfig`, `StorageConfig` from
`@kwivajs/storage`, `CacheConfig`/`KvConfig` from `@kwivajs/core`, `SearchConfig`
from `@kwivajs/data`, and `McpConfig` from `@kwivajs/mcp`). The file name is
the section key. Merge precedence: environment > `src/config/<section>.ts` >
built-in defaults (ADR-0013).

```ts
// src/config/app.ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({ port: 3000, url: "http://localhost:3000" });
```

```ts
// src/config/database.ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({ driver: "pglite", dataDir: "./var/pgdata" });
```

```ts
// src/config/auth.ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({ providers: { email: true } });
```

```ts
// src/config/logger.ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({ level: "info", sink: "console" });
```

```ts
// src/config/storage.ts
export default defineConfig({
  default: "uploads",
  disks: { uploads: { driver: "local" } },
  tenant: { scoped: true, prefix: "app" },
});

// src/config/workflows.ts
export default defineConfig({
  backend: "postgres",
  postgres: { url: env("DATABASE_URL") },
  worker: { concurrency: 10, leaseDurationMs: 30_000 },
});

// src/config/mcp.ts
export default defineConfig({
  enabled: true,
  transport: "streamable",
  auth: "session",
  models: ["post"],
  readOnly: false,
});
```

## src/app/panel/ and the visual layer

`src/app/panel/` is the default discovery tree for `@kwivajs/panel`. One
`definePanel*` factory lives per file; descriptors compile into
`src/.kwiva/types/panel.manifest.gen.ts`. Generated pages are ordinary page
modules under `src/.kwiva/pages/panel/` with an app-owned shell at
`src/ui/layouts/panel/`; assets come from the single `asset-manifest.gen.json`.
`src/config/panel.ts` names the base path, mode, features, abilities and view
flags only; it never holds credentials. `@kwivajs/ui-kit` is a package, not an app
folder: generated screens import its Base UI components, icon names, tokens,
table, view, chart and auth-pattern subpaths. It adds no calendar surface and
no second icon set. `@kwivajs/ui` does not depend on ui-kit.

## Directory rules

- Feature modules mirror the global tree under `src/modules/<scope>/`
  (ADR-0108): one `module.ts` per scope, optionally `config.ts`, and the same
  unit folders plus `database/` and `mcp/tools/`. Model const names stay
  globally unique; controller route ids and service keys are scoped.
- One construct per file by default; `defineX` names match file names
  (`posts-controller.ts` exports `postsController`).
- Discovered folders (models, services, http/controllers, http/middleware,
  policies, jobs, events, tasks, commands, `mcp/tools`, health,
  notifications, pages, and every `panel/**` folder above) are registered by
  folder scan — no imports in
  `bootstrap/app.ts`. `http/contracts/` holds plain `defineContract` modules
  imported by controllers (never discovered).
  `src/config/{cache,kv,storage,search,mcp,workflows,panel,health,routes,locale}.ts` are plain sections (not
  factories); local storage files live in the gitignored `storage/` folder.
  Translation catalogs live in `src/lang/<locale>/<namespace>.ts` and are
  loaded by `@kwivajs/i18n`, not discovered as app units.
- `src/ui/layouts/` holds plain components: `root.tsx` wraps every page,
  path-mirrored files scope their subtree (`admin/users.tsx` →
  `/admin/users/**`); the deepest match wraps first, ancestors compose
  outward (ADR-0013).
- `src/config/` sections replace constructor-style config: no
  `defineDatabase` / `defineAuth` / `defineClient` — just typed option
  objects (ADR-0013).
- `src/database/` holds generated artifacts; hand-written migrations extend
  them with raw schema statements when generated drift is exhausted.
- `tests/feature` exercises requests through the real pipeline; `tests/unit`
  tests services and models directly (ADR-0008 keeps services HTTP-free).
- Everything outside `bootstrap/app.ts` and `src/config/` is imported from
  `@kwivajs/*` packages only (ADR-0009).

## The same layout everywhere

The generator output, the docset, and the example apps share this tree verbatim,
so a tutorial page matches the scaffolded app exactly.
