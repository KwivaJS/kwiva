# M1 — Core

**Goal:** `@kwivajs/core` package: `defineApp`, `defineConfig`, `loadConfig`
(`src/config/*.ts` discovery, merge, env overrides, section validation),
context object, logger, typed errors, model IR. Config discovery lives in
core's `config/` domain (the standalone `@kwivajs/config` package was merged
into core during implementation — packaging consolidation, no behavior
change).

**Depends on:** M0.
**Enables:** M2, M3, M7 (all depend on core).

---

## Skills to load

| Skill                            | When                                      |
| -------------------------------- | ----------------------------------------- |
| `clean-architecture`             | All batches — dependency rule enforcement |
| `typescript-advanced-types`      | Batches 1.1, 1.4 — generics, IR types     |
| `error-handling-patterns`        | Batch 1.3 — error taxonomy                |
| `api-and-interface-design`       | Batch 1.4 — public surface design         |
| `verification-before-completion` | M1 gate — final verification              |

---

## Batch 1.1 — defineApp + defineConfig + context `[parallel]`

**Skills:** `clean-architecture`, `typescript-advanced-types`

**Description:** Implement `defineApp` (application assembly by folder
discovery, ADR-0013), `defineConfig` (per-section config calls) plus
`loadConfig` (`src/config/*.ts` discovery/merge, in `core/src/config/`), and
the request context object.

### Checklist

- [ ] Create `packages/core/src/app/define-app.ts`
- [ ] `defineApp(options)` where options type is:
  ```ts
  interface AppDefinition {
    name: string;
    // Additive registrations — units outside the app tree only (ADR-0013);
    // default folders are discovered, never listed here.
    models?: ModelDefinition[];
    controllers?: ControllerDefinition[];
    middleware?: MiddlewareDefinition[];
    services?: ServiceDefinition[];
    policies?: PolicyDefinition[];
    pages?: PageDefinition[];
    jobs?: JobDefinition[];
    events?: EventDefinition[];
    macros?: Record<string, MacroDefinition>;
    state?: Record<string, unknown>;
    decorate?: Record<string, unknown>;
    resolve?: Array<[string, Resolver]>;
  }
  ```
- [ ] Returns an `AppDefinition` record (not the running server)
- [ ] Discovery: scan `src/app/{models,services,policies,jobs,events,tasks,
commands}`, `src/app/http/{controllers,middleware}`, `src/ui/pages` and
      register every declared unit; dedupe by const identity when a unit also
      appears in an additive array
- [ ] Page route derivation (ADR-0014): derive each discovered page's route
      pattern from its file path (`index.tsx` → directory root, `$param` →
      `:param`, lone `$` → `*`); explicit `definePage(path, …)` wins; two pages
      deriving the same pattern → error
- [ ] Providers derive from config sections (`database` → data provider,
      `auth` → sessions provider) — no `providers` option (ADR-0013)
- [ ] Create `packages/core/src/config/define-config.ts`
- [ ] `defineConfig(options)` — validates one config section (each
      `src/config/*.ts` file calls it):
  ```ts
  interface ConfigDefinition {
    app?: { name?: string; port?: number; host?: string };
    database?: DatabaseConfig;
    routes?: Record<string, RouteRule>;
    auth?: AuthConfig;
    client?: ClientConfig;
    logger?: { level?: string; sink?: string };
    // one entry per src/config/<key>.ts file
  }
  ```
- [ ] Create `packages/core/src/config/loader.ts`
- [ ] `loadConfig(dir = 'src/config')` — discover `*.ts`, key each by file
      name, merge into `ConfigDefinition`, apply env overrides, validate
      (env > file > defaults, ADR-0013)
- [ ] Create `packages/core/src/context/context.ts`
- [ ] `createContext(app)` produces the request context:
  ```ts
  interface RequestContext {
    request: Request;
    response: Response;
    session: Session | null;
    user: User | null;
    params: Record<string, string>;
    query: Record<string, string>;
    body: unknown;
    store: Record<string, unknown>;
    logger: Logger;
  }
  ```
- [ ] Export everything from `packages/core/src/index.ts` (re-exports the
      `app/`, `config/`, `context/`, `logger/`, `errors/`, `model/` domains)

### Documentation

- `docs/framework/07-feature-catalog.md#defineapp` — defineApp signature
- `docs/framework/project-structure.md` — discovery folders, `src/config/`
- `docs/framework/11-server.md#request-lifecycle` — context shape
- `docs/framework/adr/ADR-0009-definex-surface-covenant.md` — defineX rule
- `docs/framework/adr/ADR-0013-convention-based-assembly.md` — discovery,
  config sections, derived providers

### Commit

```
feat(core): implement defineApp, defineConfig, and request context
```

---

## Batch 1.2 — Logger (evlog wrapper) `[parallel with 1.1]`

**Skills:** `clean-architecture`

**Description:** Wrap evlog behind a framework logger interface. The logger
is app-scoped (singleton); `child()` creates request-scoped loggers.

### Checklist

- [ ] Create `packages/core/src/logger/logger.ts`
- [ ] Logger interface:
  ```ts
  interface Logger {
    info(message: string, data?: Record<string, unknown>): void;
    warn(message: string, data?: Record<string, unknown>): void;
    error(message: string, data?: Record<string, unknown>): void;
    child(bindings: Record<string, unknown>): Logger;
  }
  ```
- [ ] `createLogger(config)` factory that configures evlog
- [ ] `createContextLogger(requestId)` for request-scoped logging
- [ ] Export `Logger`, `createLogger`, `createContextLogger` from index

### Documentation

- `docs/framework/adr/ADR-0004-evlog-logging.md` — evlog as engine

### Commit

```
feat(core): implement structured logger with evlog
```

---

## Batch 1.3 — Typed errors `[parallel with 1.1]`

**Skills:** `error-handling-patterns`

**Description:** Implement the error taxonomy and typed exception classes
that all packages use.

### Checklist

- [ ] Create `packages/core/src/errors/errors.ts`
- [ ] Error codes:
  ```ts
  type ErrorCode =
    | "BAD_REQUEST"
    | "UNAUTHORIZED"
    | "FORBIDDEN"
    | "NOT_FOUND"
    | "CONFLICT"
    | "VALIDATION"
    | "RATE_LIMITED"
    | "INTERNAL";
  ```
- [ ] `KwivaError` base class: `code`, `message`, `requestId?`, `fields?`
- [ ] Convenience classes: `NotFoundError`, `ForbiddenError`, `ConflictError`, `ValidationError`
- [ ] `error(code, data)` helper function
- [ ] Export all from index

### Documentation

- `docs/framework/11-server.md#error-handling` — error handling
- `docs/framework/11-server.md#the-taxonomy` — code table

### Commit

```
feat(core): implement error taxonomy and KwivaError
```

---

## Batch 1.4 — Model IR (additive-only contract) `[parallel with 1.1]`

**Skills:** `typescript-advanced-types`, `api-and-interface-design`

**Description:** Define the frozen model IR types that are the additive-only
contract between `@kwivajs/core` and `@kwivajs/data`. Convention-based naming:
the const reference IS the model identity; no string name in the IR.

### Checklist

- [ ] Create `packages/core/src/model/model-ir.ts`
- [ ] Model IR types:
  ```ts
  interface FieldDefinition {
    type: string;
    nullable: boolean;
    defaultValue?: unknown;
    unique: boolean;
    indexed: boolean;
  }
  interface RelationDefinition {
    type: "belongsTo" | "hasMany" | "manyToMany";
    target: string;
    nullable: boolean;
  }
  interface IndexDefinition {
    columns: string[];
    unique: boolean;
  }
  interface ModelDefinition {
    fields: Record<string, FieldDefinition>;
    relations: Record<string, RelationDefinition>;
    indexes: IndexDefinition[];
    hooks: HookDefinition[];
  }
  ```
- [ ] Export `ModelDefinition`, `FieldDefinition`, `RelationDefinition`, `IndexDefinition`
- [ ] Snapshot test asserting IR shape stability

### Documentation

- `docs/framework/10-database.md#model-ir-and-additive-only-rule` — IR contract
- `docs/framework/adr/ADR-0009-definex-surface-covenant.md` — additive-only

### Commit

```
feat(core): define model IR types (additive-only contract)
```

---

## M1 gate

```bash
cd packages/core
bun run typecheck
bun test
cd ../..
bun test test/functionality/
```

Create changeset: `@kwivajs/core` — minor bump — "Core package with defineApp, defineConfig, loadConfig, context, logger, errors, and model IR."

### What DONE looks like

- `packages/core/src/app/define-app.ts` exports `defineApp`
- `packages/core/src/config/define-config.ts` exports `defineConfig`
- `packages/core/src/config/loader.ts` exports `loadConfig`
- `packages/core/src/context/context.ts` exports `createContext`, `RequestContext`
- `packages/core/src/logger/logger.ts` exports `createLogger`, `Logger`
- `packages/core/src/errors/errors.ts` exports `KwivaError`, error codes, convenience classes
- `packages/core/src/model/model-ir.ts` exports model IR types (no `name` field)
- All type-check and pass tests
- Engine-seal and graph gates still pass
- Changeset created
