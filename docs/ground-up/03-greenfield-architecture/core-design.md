# Core design

> What `@kwivajs/core` should be in the greenfield architecture: the dependency-free
> contract layer plus the application kernel runtime. Current state: 9,078 lines,
> 9 entry points, sealed keyv/evlog engines.

## 1. Responsibility

`core` is the bottom of the framework. It must be installable and useful with no
other `@kwivajs/*` package, and it must never import HTTP, data, auth or jobs.

It owns:

1. **Contracts** other packages compile against: errors, context, config, model
   IR, Standard Schema helpers, unit seams, logger interface.
2. **The application kernel**: `defineApp`, discovery, module assembly, provider
   resolution, lifecycle.
3. **Framework primitives**: collection, data-path helpers, guards, work/retry,
   HTML escaping, Bun-native file helpers.
4. **Sealed infrastructure engines**: keyv (cache/KV) and evlog (logging) remain
   the only engines, each in one domain folder.

It does not own:

- HTTP, routing, middleware (→ `http`).
- SQL, models (→ `data`).
- Auth, events, jobs, mail, storage (→ their packages).
- CLI parsing (→ `cli`).

## 2. Domain layout (greenfield)

```
core/src/
  app/          defineApp, discovery, modules, kernel, providers
  config/       defineConfig, loader, env refs, validation
  context/      AppContext, RequestContext, runtime scope (one ALS)
  errors/       KwivaError, codes, HTTP mapping, normalization
  logger/       Logger contract + evlog adapter
  store/        StoreDriver contract + keyv adapter + driver registry
  cache/        Cache facade (instance-scoped)
  kv/           Kv facade (instance-scoped)
  model/        frozen Model IR types only
  command/      command definition types
  collection/   Collection + standalone helpers
  helpers/      data paths, predicates, numeric, time, ambient access
  standard-schema/  validate, issues, parse
  work/         retry policy and outbound message contract
```

Differences from today: cache/KV are instance-scoped (no process singletons);
`pagination.ts` is removed (duplicate and unused); `values.ts`/`guards.ts` remain
as browser-safe subpath entry points.

## 3. Context contract

```ts
interface AppContext<S = ServiceRegistry> {
  readonly config: AppConfig;
  readonly services: S; // typed registry
  readonly state: AppState;
  readonly logger: Logger;
  db?: DatabaseHandle; // installed by the data unit
  permissions?: PermissionChecker; // installed by auth
}
```

- No `decorate` / `resolve` string bags: typed `state` via declaration merging.
- `RequestContext` stays minimal (`request`, `params`, `query`, `store`, `logger`,
  `app`); HTTP extends it additively.
- The ambient scope is a single `AsyncLocalStorage<RuntimeScope>` rather than
  seven (see `runtime-design.md`).

## 4. Kernel summary

- `defineApp` → plain definition.
- `createApp` → instance owning config, provider graph, modules, resources.
- Discovery at boot; explicit additive registration merged.
- Providers with lifetimes (`singleton`/`request`/`transient`) resolved into an
  immutable graph; request scope instantiated from a precomputed plan.
- Ordered boot phases, reverse disposal, aggregated errors.
- Details: `application-kernel.md`, `dependency-injection.md`.

## 5. Public API tiers

| Tier       | Entry                  | Contents                                                                                      |
| ---------- | ---------------------- | --------------------------------------------------------------------------------------------- |
| App-facing | `@kwivajs/core`        | `defineApp`, `defineModule`, `defineProvider`, `defineService`, error classes, helpers, types |
| Advanced   | `@kwivajs/core/kernel` | kernel creation, testing overrides                                                            |
| Internal   | not exported           | assembly, projections, registry internals                                                     |

The barrel stops re-exporting everything. Internal functions (`bindServiceName`,
`instantiateServices`, `createKernel`'s assembly helpers) move behind an internal
subpath or are not exported.

## 6. Engine seals

- `keyv` + `@keyv/sqlite` only in `store/`.
- `evlog` only in `logger/`.
- `@standard-schema/utils` only in `standard-schema/` (or removed in favor of a
  local 20-line helper).
- No engine type appears in a public signature.

## 7. Performance constraints

- `createContext` allocates one object and no `Response`, no closures per field
  (shared method table).
- Cache/KV memory driver does no JSON encoding for in-memory values (serialize
  only at external drivers).
- Logger level check before any allocation.
- Boot discovery is the only filesystem walk; it is O(files) once.

## 8. Testability

- Kernel tests create multiple instances in one process with provider overrides.
- Cache/KV tests use the memory driver and assert isolation between instances.
- No test requires the HTTP package.

## 9. Open questions

- **Q-C1.** Is `@keyv/sqlite` still justified for the file driver, or should the
  framework use `bun:sqlite` directly? (Bun-native principle vs keyv uniformity.)
- **Q-C2.** Keep `CommandContext` types in core or move them to CLI? (They are
  CLI-owned; core only needs the definition seam.)
- **Q-C3.** Is `Collection` core's job at all, or a helper package?
