# Plan — app feature modules

**Status**: In progress · **Date**: 2026-11-17 (updated 2026-12-09)
**Implemented**: M0–M2 core contract/discovery/assembly/boot/config and M3 CLI
generators/loaders (ADR-0108, `@kwivajs/core`). M4–M6 remain.
**ADR**: this plan owns `ADR-0108 — app feature modules` and
`ADR-0109 — module-aware generated manifest` under the numbering registry in
`docs/framework/adr/ADR-0025-adr-numbering-registry.md`. Phase M5 may write the
second ADR from that reserved slot.
**Scope**: framework contract, discovery, assembly, boot seam, CLI generators,
docs, tests, and one example refactor. No new engine and no new package.
**Sequence**: separate from R2b, Neon, and Cloudflare waves. Coordinate M5 with
provider manifest work before either provider consumes module folders.

---

## 1. Goal

Add first-class **app feature modules** to Kwiva: an app-local composition unit
that groups related models, services, controllers, middleware, policies, jobs,
events, tasks, commands, MCP tools, pages, and optional config/migrations under
one folder.

A module is not a new npm package, not a replacement for `defineApp`, and not a
runtime plugin system. It is a discovery and namespacing boundary inside one
Kwiva application.

Today `defineApp` discovers one flat application tree:

```text
src/app/models/
src/app/services/
src/app/http/controllers/
src/app/policies/
src/ui/pages/
...
```

That is correct for small apps, but larger apps need to answer three questions
without ad-hoc wiring:

1. Which units belong to one feature?
2. What URL namespace does the feature own?
3. How do two features avoid identity and route collisions?

Modules answer all three while preserving the convention-first rule: no
string names in factories, no import list in `bootstrap/app.ts`, and one home
for each construct.

### In scope

- `defineModule` in `@kwivajs/core`.
- Module discovery under `src/modules/<scope>/`.
- Scoped unit identity and module route prefixes.
- Additive module registration on `AppDefinition`.
- Boot-seam support in `@kwivajs/testing/boot`.
- `kwiva make:module` and `--module` on existing generators.
- Optional module config and module-local migrations in later phases.
- Generated-manifest support for bundled providers.
- Docs, ADR, tests, changesets, and gates.
- Refactor `examples/todo-app-m4-m7` into modules as the proof.

### Out of scope

- New `@kwivajs/modules` package.
- New engine, runtime, or dependency edge.
- Nest-style `imports`/`exports` between modules in the first waves.
- A module-level DI container.
- Module-level auth providers or database drivers.
- Table-name prefixing.
- Module-local layouts in the first waves.
- Cloudflare or Neon implementation work; this plan only defines the manifest
  contract they must consume.
- Model IR changes.
- Baseline increases in the size-budget gate.

---

## 2. Design principles

1. **Core owns composition.** `defineApp`, config loading, discovery, and
   assembly already live in `@kwivajs/core`; modules belong there too.
2. **No new engine.** No engine-seal entry and no package graph edge are added.
3. **Convention before configuration.** Const export name is identity; folder
   name is scope; file location is registration.
4. **Additive only.** Existing global discovery keeps working. Modules are a
   second discovery source, not a replacement.
5. **Scoped identity.** A unit named `PostsController` can exist in two
   modules because identity becomes `scope:name`.
6. **Explicit boundaries.** Route prefixes are declared once on the module,
   not repeated on every controller and page.
7. **No hidden globals.** Module state/decorate/resolve entries follow the
   existing app-context path; no new ambient store.
8. **Bundle parity.** Anything discovered from disk in dev must be representable
   in the generated manifest used by Neon and Cloudflare builds.
9. **Small files.** Split discovery from assembly from routing so the
   size-budget gate stays green without baseline changes.

---

## 3. Folder layout

### 3.1 Module root

```text
src/modules/<scope>/
├── module.ts                  # required: exports one defineModule const
├── config.ts                  # optional, phase M2
├── models/
├── services/
├── http/
│   ├── controllers/
│   ├── middleware/
│   └── contracts/             # plain imports, never discovered
├── policies/
├── jobs/
├── events/
├── tasks/
├── commands/
├── mcp/
│   └── tools/
├── ui/
│   └── pages/
└── database/
    ├── migrations/            # optional, phase M5
    └── seeders/               # optional, phase M5
```

Every discovered folder needs an `index.ts` for the folder-convention gate.
Generators create those files rather than empty folders.

### 3.2 Example

```text
src/modules/blog/
├── module.ts
├── models/
│   └── post.ts
├── services/
│   └── posts-service.ts
├── http/
│   └── controllers/
│       └── posts-controller.ts
├── policies/
│   └── posts-policy.ts
└── ui/
    └── pages/
        ├── index.tsx
        └── $slug.tsx
```

```ts
// src/modules/blog/module.ts
import { defineModule } from "@kwivajs/core";

export const BlogModule = defineModule({
  prefix: "/blog",
});
```

No `name: "blog"` argument: the folder supplies scope and the exported const
supplies identity.

---

## 4. Public contract

### 4.1 `defineModule`

Add to `@kwivajs/core`:

```ts
export interface ModuleDefinition {
  /** URL namespace prepended to controllers and pages. */
  prefix?: string;

  /** Set false to skip discovery without deleting the folder. */
  enabled?: boolean;

  /** Module-scoped middleware available to module controllers. */
  middleware?: MiddlewareDefinition[];

  /** Additive app-context bags, merged after global app values. */
  state?: Record<string, unknown>;
  decorate?: Record<string, unknown>;
  resolve?: Array<[string, Resolver]>;
}

export function defineModule(options: ModuleDefinition): ModuleDefinition {
  return { ...options };
}
```

`defineModule` is intentionally small. Anything not needed for scope,
enablement, routing, or context is deferred.

### 4.2 `AppDefinition` extension

```ts
export interface AppDefinition {
  name: string;

  // existing additive arrays ...
  models?: ModelUnit[];
  controllers?: ControllerDefinition[];
  // ...

  /** Additive modules shipped outside the app tree. */
  modules?: ModuleDefinition[];
}
```

`modules` follows the same rule as `controllers` and `models`: it registers
units outside the app tree. Folder-discovered modules are never listed here.

### 4.3 Internal registry types

Add internal types under `packages/core/src/modules/` and export only what
consumers need:

```ts
export interface ModuleScope {
  /** Folder name, e.g. "blog". */
  name: string;
  /** Const export name, e.g. "BlogModule". */
  identity: string;
  /** Source path relative to app root. */
  source: string;
  definition: ModuleDefinition;
}

export interface ScopedRegisteredUnit<U = unknown> {
  name: string;
  source: string;
  unit: U;
  route?: string;
  module?: ModuleScope;
}

export interface ModuleRegistry {
  modules: ModuleScope[];
  units: Record<UnitKind, ScopedRegisteredUnit[]>;
}
```

`RegisteredUnit` gains an optional `module?: ModuleScope` field. The existing
fields do not change.

### 4.4 Barrel additions

Add to the `@kwivajs/core` barrel:

- `defineModule`
- `ModuleDefinition`
- `ModuleScope`
- `ScopedRegisteredUnit`
- `ModuleRegistry`

The barrel snapshot changes are additive only.

---

## 5. Discovery

### 5.1 Module definition discovery

New file: `packages/core/src/modules/discover-modules.ts`.

Algorithm:

1. Read top-level directories under `src/modules`.
2. For each directory, look for `module.ts`.
3. Import it and collect exported objects.
4. Require exactly one exported `ModuleDefinition` whose export name ends with
   `Module`.
5. Skip modules whose `enabled === false`.
6. Record a `ModuleScope` with:
   - `name` = directory name
   - `identity` = export name
   - `source` = `src/modules/<scope>/module.ts`
   - `definition` = imported object

Errors:

- A folder with no `module.ts` is ignored, not an error, so partially scaffolded
  folders do not break dev.
- A `module.ts` with zero or multiple valid exports throws a startup error
  naming the file.
- An exported object whose name ends with `Module` but is not a
  `ModuleDefinition` throws a startup error naming the export.

### 5.2 Unit discovery inside a module

New file: `packages/core/src/modules/discover-module-units.ts`.

Each module folder is scanned with the same unit kinds and folder rules as the
app root, rooted at the module directory:

```text
models                  → src/modules/<scope>/models
services                → src/modules/<scope>/services
policies                → src/modules/<scope>/policies
jobs                    → src/modules/<scope>/jobs
events                  → src/modules/<scope>/events
tasks                   → src/modules/<scope>/tasks
commands                → src/modules/<scope>/commands
controllers             → src/modules/<scope>/http/controllers
middleware              → src/modules/<scope>/http/middleware
pages                   → src/modules/<scope>/ui/pages
mcp tools               → src/modules/<scope>/mcp/tools
```

Notes:

- `http/contracts/` remains plain imported modules, never discovered.
- `database/migrations/` and `database/seeders/` are added in phase M5.
- `ui/layouts/` is global in the first waves; module-local layouts are deferred.
- Pages are walked recursively, as at the app root. All other kinds stay flat.
- Every unit receives `module: ModuleScope`.

### 5.3 Existing discovery stays intact

`packages/core/src/app/discover.ts` keeps scanning the global app tree. The new
module discovery runs after it and returns a separate `ModuleRegistry`.

That gives three sources in final assembly:

1. global discovered units
2. module discovered units
3. explicit additive units on `AppDefinition`

---

## 6. Assembly, identity, and collisions

New file: `packages/core/src/app/assemble-modules.ts`.

### 6.1 Merge order

```text
global discovered
→ module discovered
→ AppDefinition additive arrays
```

Dedupe key:

```ts
function unitKey(unit: ScopedRegisteredUnit): string {
  return unit.module === undefined
    ? unit.name
    : `${unit.module.name}:${unit.name}`;
}
```

This lets `BlogModule` and `AdminModule` both export `PostsController`.

### 6.2 Collision rules

| Collision                                 | Behavior                                      |
| ----------------------------------------- | --------------------------------------------- |
| Same key within one scope                 | Throw at assembly time with both source paths |
| Same const name in different modules      | Allowed; scoped keys differ                   |
| Same const name global vs module          | Allowed; scoped keys differ                   |
| Same final HTTP route                     | Throw at boot with both source paths          |
| Same module folder scope                  | Impossible; folder names are unique           |
| Same module identity const in two folders | Throw; identity must be unique                |

Route collisions are checked after module prefixes and page route derivation
are applied.

### 6.3 Additive units from `defineApp`

Additive arrays remain global scope. They are named `additive:<index>` today;
with modules present, that is still unique because module units use
`module.name:name`.

If an additive module is passed via `AppDefinition.modules`, its units receive
a synthetic module scope named `additive:<index>` and identity
`AdditiveModule<index>` only for diagnostics. The caller should still use a real
`defineModule` export when shipped from a package.

---

## 7. Routing

New file: `packages/core/src/modules/module-route.ts`.

### 7.1 Controllers

```text
final prefix = joinRoute(module.prefix, controller.prefix)
```

Example:

```ts
// BlogModule prefix: "/blog"
// PostsController prefix: "/posts"
// api.get("/:id", handler)

final route = GET /blog/posts/:id
```

If the module has no prefix, controller prefixes are unchanged.

### 7.2 Pages

```text
final page route = joinRoute(module.prefix, derivedOrExplicitPagePath)
```

Example:

```text
src/modules/blog/ui/pages/index.tsx     → /blog
src/modules/blog/ui/pages/$slug.tsx     → /blog/:slug
```

An explicit `PageDefinition.path` wins over the file-derived path within the
module, then the module prefix is applied. Absolute, module-independent routes
should be declared outside a prefixed module.

### 7.3 Joining rules

- Trim duplicate `/`.
- Preserve `:` params and `*` splats.
- Preserve trailing-slash semantics already used by the router.
- A prefix of `/` is treated as no prefix.
- Nested prefixes do not rewrite model table names or API contract paths.

### 7.4 Other constructs

| Construct                            | Module behavior                                    |
| ------------------------------------ | -------------------------------------------------- |
| Middleware                           | Module-scoped; module controllers can reference it |
| Policies                             | Registered globally with scoped identity           |
| Models                               | No table prefix by default                         |
| Jobs/events/tasks/commands/MCP tools | Global registration with scoped identity           |
| Services                             | Plain units; no routing effect                     |

---

## 8. Config

### 8.1 Phase 1

No module config. Modules read existing global config from the app context.

### 8.2 Phase 2

Optional `src/modules/<scope>/config.ts` exports a plain config object. It is
loaded by core and merged as:

```ts
config.modules.<scope> = { ...exportedConfig };
```

Rules:

- Module config is namespaced only.
- It must not mutate `database`, `auth`, `client`, `storage`, `cache`, `kv`,
  `search`, `mcp`, or other global sections.
- Global config precedence remains environment > `src/config/*.ts` > defaults.
- Module config follows the same env-override convention under its namespace
  once the loader supports nested sections.
- A module that requires global config documents that requirement instead of
  writing it.

Example:

```ts
// src/modules/blog/config.ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  postsPerPage: 20,
  allowHtml: false,
});
```

Available as:

```ts
ctx.config.modules.blog.postsPerPage;
```

---

## 9. Migrations and seeders

Phase M5 only.

Module-local paths:

```text
src/modules/<scope>/database/migrations/
src/modules/<scope>/database/seeders/
```

Migration key:

```text
<scope>:<filename>
```

Ordering:

1. global migrations
2. module migrations, sorted by scope then filename
3. explicit additive migrations

No table-name rewriting. The model IR stays frozen and additive-only.

Seeders follow the same scope sort. Module factories live under
`src/modules/<scope>/database/factories/` and are plain imports, like global
factories.

---

## 10. Boot seam

`@kwivajs/testing/boot` remains the only orchestration home (ADR-0024).

Changes in `packages/testing/src/boot/boot-app-root.ts`:

1. Call `assembleApp`, which now returns global + module units.
2. Mount module controllers through the same `isControllerLike` path.
3. Build pages from module page units with derived routes already applied.
4. Pass module policies into `policiesFromModules` with scoped names.
5. Merge module `state`, `decorate`, and `resolve` into the app context.
6. Add `appUnits.modules` to the boot result.
7. Leave `configureDb`, `mountModelRoutes`, and provider-specific options
   unchanged.

No new package dependency is introduced. `core → testing → cli` remains the
composition path.

---

## 11. CLI generators

### 11.1 `make:module`

```bash
kwiva make:module blog
```

Creates the folder tree from §3 with `index.ts` files in every discovered
folder and a starter `module.ts`:

```ts
import { defineModule } from "@kwivajs/core";

export const BlogModule = defineModule({
  prefix: "/blog",
});
```

The derived prefix comes from the module name: kebab-case to `/kebab-case`.

### 11.2 `--module` on existing generators

```bash
kwiva make:controller PostsController --module blog
kwiva make:model Post --module blog
kwiva make:policy PostsPolicy --module blog
kwiva make:page blog/index --module blog
```

Path resolution centralizes in one helper:

```ts
resolveUnitPath(kind, name, module?)
```

Rules:

- Without `--module`, use the current global folder.
- With `--module`, use the module mirror folder.
- Missing module folder is an error; do not silently create a new scope from a
  unit generator.
- Generator tests use temp dirs and assert exact output paths.

### 11.3 Help output

Update `packages/cli/src/commands/index.ts` with `make:module` and the
`--module` option in relevant generator help.

---

## 12. Generated manifest for bundled providers

Neon and Cloudflare plan docs currently propose a generated module containing
config, units, layouts, and assets. Module discovery must be part of that
manifest before provider implementation.

Additive manifest shape:

```ts
interface GeneratedAppManifest {
  config: ConfigEntry[];
  units: Record<UnitKind, ManifestUnit[]>;
  modules: Array<{
    scope: string;
    identity: string;
    source: string;
    prefix?: string;
    enabled: boolean;
    units: Record<UnitKind, ManifestUnit[]>;
  }>;
  layouts: LayoutEntry[];
  assets: AssetEntry[];
}
```

Rules:

- Dev uses disk discovery.
- Bundled builds use the manifest.
- Both paths produce the same `ModuleRegistry`.
- Module folders must not be read from `process.cwd()` in a bundle.
- `wrangler`/Neon startup gates must see the same number of modules as dev.

This is an additive contract; no current manifest entry is removed.

---

## 13. Docs to update

| File                                                             | Change                                            |
| ---------------------------------------------------------------- | ------------------------------------------------- |
| `docs/framework/project-structure.md`                            | Add `src/modules/` tree and directory rules       |
| `docs/framework/07-feature-catalog.md`                           | Add `defineModule` entry and generator name       |
| `docs/framework/06-package-map.md`                               | Add module exports to `@kwivajs/core`             |
| `docs/framework/adr/ADR-0108-app-feature-modules.md`             | New ADR                                           |
| `docs/framework/adr/ADR-0109-module-aware-generated-manifest.md` | New ADR in M5                                     |
| `docs/r1-r2-r3.md` or new cycle doc                              | Sequence module work separately                   |
| `docs/integrations/neon.md`                                      | Mention modules in generated manifest section     |
| `docs/integrations/cloudflare.md`                                | Mention modules in generated manifest section     |
| `docs/plans/modules.md`                                          | This document; update with links after each phase |

---

## 14. ADRs

### 14.1 ADR-0108 — app feature modules

Decision record covering:

- `defineModule` in `@kwivajs/core`
- folder-derived scope and const-derived identity
- additive discovery alongside global folders
- scoped unit identity
- module route prefixes
- no new engine/package/graph edge
- deferred inter-module imports and DI

### 14.2 ADR-0109 — module-aware generated manifest

Decision record covering:

- manifest representation of modules
- parity between disk discovery and bundle manifest
- additive manifest fields
- provider consumption boundary

If the Cloudflare ADR reservations are merged first, shift both numbers to the
next free values and update this plan.

---

## 15. Phases

### M0 — ADR and public contract

**Goal:** approve and type the surface.

Changes:

- Write ADR-0108.
- Add `defineModule`, `ModuleDefinition`, and barrel exports.
- Add `AppDefinition.modules`.
- Add unit tests for factory pass-through and additive registration.
- Add `minor` changeset for `@kwivajs/core`.

**Exit criteria**

- ADR merged.
- `@kwivajs/core` exports the new surface.
- Barrel snapshot updated additively.
- Tests pass.

---

### M1 — Discovery and assembly

**Goal:** discover modules and produce a scoped registry.

Changes:

- Add `packages/core/src/modules/` with:
  - `index.ts`
  - `define-module.ts`
  - `discover-modules.ts`
  - `discover-module-units.ts`
  - `module-route.ts`
- Add `packages/core/src/app/assemble-modules.ts`.
- Extend `assembleApp` to merge module units.
- Add scoped identity and collision errors.
- Add route derivation tests.
- Add fixture modules with colliding unit names.

**Exit criteria**

- A fixture app with two modules boots.
- Two modules can export `PostsController`.
- Duplicate identity in one scope throws.
- Duplicate final route throws.
- No size-budget baseline change.

**Changeset**

- `minor` for `@kwivajs/core`.

---

### M2 — Boot seam and routing

**Goal:** make module units real HTTP and app-context units.

Changes:

- Update `bootAppFromRoot` for module controllers, pages, policies, middleware,
  and context bags.
- Apply module prefixes to controllers and pages.
- Add `appUnits.modules`.
- Add boot-level HTTP tests against `/blog/...`.
- Add module config loading under `config.modules.<scope>`.

**Exit criteria**

- `/blog` page renders.
- `/blog/posts` controller route answers.
- Module policy is registered.
- Module config is visible in context.
- Global units still work unchanged.

**Changeset**

- `minor` for `@kwivajs/core`, `@kwivajs/testing`.

---

### M3 — CLI and scaffold

**Goal:** make modules ergonomic from a cold app.

Changes:

- Add `make:module`.
- Add `--module` to unit generators.
- Centralize path resolution.
- Update CLI help.
- Add temp-dir generator tests.

**Exit criteria**

- `kwiva make:module blog` creates a bootable module.
- `kwiva make:controller PostsController --module blog` writes into the module.
- No generator writes outside its intended root.
- Folder-convention gate passes on generated output.

**Changeset**

- `minor` for `@kwivajs/cli`.

---

### M4 — Example refactor

**Goal:** prove the model on a real app.

Changes:

- Refactor `examples/todo-app-m4-m7` into modules:
  - `src/modules/todos/`
  - `src/modules/auth/`
  - `src/modules/admin/`
- Keep the same HTTP surface.
- Add module-focused tests.
- Document the refactor in the example README if one exists.

**Exit criteria**

- Existing example tests pass unchanged.
- Module routes match pre-refactor routes.
- No behavior change.

**Changeset**

- No package changeset unless a generator or framework fix is needed.

---

### M5 — Manifest, migrations, and seeders

**Goal:** make modules work in bundled providers and own their schema artifacts.

Changes:

- Write ADR-0109.
- Extend generated manifest with module entries.
- Add module-local migrations and seeders.
- Add migration ordering tests.
- Update Neon and Cloudflare docs.

**Exit criteria**

- Dev and manifest discovery produce equivalent registries.
- Bundled build boots with the same module routes.
- Module migrations run in deterministic order.
- No provider implementation is merged by this phase.

**Changeset**

- `minor` for `@kwivajs/core`
- `minor` for `@kwivajs/data` if migration APIs change

---

### M6 — Advanced composition, deferred

Only start after M0–M5 are settled and a real app need is documented.

Candidates:

- `exports` from modules
- `imports` between modules
- module-level service container
- module-scoped layouts
- feature flags from config
- per-module OpenAPI tags
- per-module rate limits

Each candidate needs its own ADR and changeset.

---

## 16. Test plan

### Unit tests — `@kwivajs/core`

- `defineModule` returns options unchanged except shallow copy.
- Module discovery ignores empty folders.
- Module discovery rejects zero/multiple module exports.
- `enabled: false` skips a module.
- Unit discovery mirrors every supported folder.
- Page routes derive correctly with `$param` and `$` splats.
- Controller prefixes join with module prefixes.
- Explicit page paths are prefixed.
- Scoped dedupe allows same const name in two modules.
- Duplicate identity in one scope throws.
- Duplicate final route throws.

### Boot tests — `@kwivajs/testing`

- Module controller answers under module prefix.
- Module page renders with global layout.
- Module policy participates in `can`/`authorize`.
- Module middleware runs.
- Module config appears under `config.modules`.
- Module state/decorate/resolve appears in app context.
- Global units and module units coexist.

### Generator tests — `@kwivajs/cli`

- `make:module` creates expected tree.
- All created folders contain `index.ts`.
- `--module` resolves to module folders.
- Missing module errors clearly.
- Generated `module.ts` parses and typechecks.

### Manifest tests

- Manifest module count equals disk module count.
- Module unit counts match between dev and manifest.
- Routes are identical between dev and manifest.
- No disk reads occur in manifest mode.

### Functionality suite

- Engine-import gate unchanged.
- Graph gate unchanged.
- Barrel snapshot additive only.
- Size budget unchanged.
- Folder convention passes generated fixture output.

---

## 17. Gates

Every phase ends with:

```bash
bun run ci
bun run test
bun run typecheck
bun run lint
bun x changeset status
```

Additional gates:

- Engine-seal map: no new engine owner.
- Graph gate: `@kwivajs/core` still has zero `@kwivajs/*` dependencies.
- Barrel surface: additions only.
- Size budget: no baseline increase.
- Folder convention: every new `src` folder has `index.ts`.
- Route collision check: no duplicate final route in tests.
- Manifest parity: dev and bundled registries match.

No live Neon or Cloudflare calls. No network-dependent tests.

---

## 18. Risks and mitigations

| Risk                                        | Mitigation                                                      |
| ------------------------------------------- | --------------------------------------------------------------- |
| Modules become god-folders                  | Keep one construct per file and mirror existing folder rules    |
| Const name collisions across modules        | Scope identity as `module:name`                                 |
| Route prefix collisions                     | Validate final routes at boot and fail with source paths        |
| Hidden cross-module imports                 | Defer `imports`/`exports`; document explicit service boundaries |
| Config precedence confusion                 | Namespace module config under `config.modules` only             |
| Global config mutation                      | Reject module config writes to global sections                  |
| Table naming surprises                      | No table prefix in v1; document this explicitly                 |
| Bundled providers cannot see module folders | Extend generated manifest in M5 before provider work            |
| Size-budget violations                      | Split discovery, assembly, and routing into small files         |
| Generator output drift                      | One central path-resolution helper and snapshot tests           |
| Partial scaffold breaks dev                 | Ignore module folders with no `module.ts`                       |
| Multiple module exports in one folder       | Startup error with file and export names                        |
| Module layouts needed earlier than planned  | Keep page layout resolution global; revisit in M6               |
| Migration ordering disputes                 | Fixed global → module → additive order with tests               |

---

## 19. Open decisions

Recommended defaults are listed first.

1. **Module definition file** — `module.ts` only. Alternative: `*.module.ts`.
2. **Module identity** — const export name; scope from folder name. Alternative:
   explicit `name` argument, rejected by convention rule.
3. **Prefix source** — explicit `prefix` in `defineModule`. Alternative: derive
   prefix from folder name; rejected because many modules need custom mounts.
4. **Page path with explicit `path`** — module prefix still applies.
   Alternative: treat explicit path as absolute; rejected as surprising.
5. **Multiple module exports per folder** — error. Alternative: allow; rejected
   because scope would be ambiguous.
6. **Module config** — namespaced at `config.modules.<scope>`. Alternative:
   merge globally; rejected because precedence becomes unclear.
7. **Module migrations** — global → module → additive. Alternative:
   timestamp-only global sort; rejected because scope ownership is lost.
8. **Inter-module imports** — deferred. Alternative: implement Nest-style
   `imports`; rejected until a concrete app need exists.
9. **Module-local layouts** — deferred to M6. Alternative: implement in M2;
   rejected because global layout resolution already has path-mirroring rules.
10. **Example scope** — refactor `todo-app-m4-m7` only. Alternative: all
    examples; rejected to keep the proof bounded.

---

## 20. Definition of done

The feature is done when:

- ADR-0108 and ADR-0109 are merged.
- `defineModule` is public from `@kwivajs/core` with a `make:module` generator.
- Modules are discovered from `src/modules/<scope>/module.ts`.
- Module units are scoped and merged with global units.
- Module prefixes apply to controllers and pages.
- Collisions fail loudly.
- Boot seam mounts module units through the existing pipeline.
- Module config is available under `config.modules`.
- Module migrations and seeders have deterministic ordering.
- Generated manifest parity is proven.
- `examples/todo-app-m4-m7` is refactored without behavior change.
- Docs and feature catalog are updated.
- Every changed package has a `minor` changeset.
- All gates in §17 pass.
- No baseline increases, no removed barrel exports, and no new engine owners.

---

## 21. Execution order

1. **M0** — ADR-0108 and public contract.
2. **M1** — core discovery and scoped assembly.
3. **M2** — boot seam, prefixes, and module config.
4. **M3** — CLI generators.
5. **M4** — `todo-app-m4-m7` refactor.
6. **M5** — ADR-0109, manifest parity, migrations, seeders.
7. **M6** — only documented, ADR-gated extensions.

Keep each phase as its own changeset and separate from R2b, Neon, and
Cloudflare work. Update this document at the end of each phase with links to
the ADR, changeset, tests, and implementation commits.
