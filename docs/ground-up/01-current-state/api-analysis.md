# API analysis (current state)

> What the framework exposes to applications, verified from barrels and manifests.

## 1. Surface size

- **30 entry points** across 18 packages (`exports` fields). `@kwivajs/core` alone has 9
  subpaths; `@kwivajs/ui-kit` has 10.
- Main barrels re-export whole domains with `export *`
  (e.g. `core/src/index.ts:3-28`, `http/src/index.ts:1-11`, `events/src/index.ts:3-9`).
- Estimated exported values: core ~90, http ~65, data ~37 (+51 types), cli ~40,
  ui ~50, ui-kit ~120, auth ~40, events ~25, jobs ~60, mail ~10, mcp ~10,
  panel ~30, storage ~8, client ~25, workflows ~15, testing ~15, http ~65.

There is no tier system: everything a package exports is equally public.
Internal-looking values are exported: `getElysia` (`http/src/server/index.ts:3`),
`createKernel`, `bindServiceName`, `instantiateServices`, `loadService`
(`core/src/app/index.ts`), `createRepository` (`data/src/index.ts:38`),
`getPglite`, `configureDatabase`.

## 2. Factory inventory (defineX)

| Package   | Factories                                                               |
| --------- | ----------------------------------------------------------------------- |
| core      | `defineApp`, `defineModule`, `defineService`, `defineCommand`           |
| http      | `defineController`, `defineMiddleware`, `defineContract`, `defineRoute` |
| data      | `defineModel`, `defineMigration`, `defineSeeder`, `defineFactory`       |
| events    | `defineEvent`, `defineListener`, `defineSubscriber`                     |
| jobs      | `defineJob`, `defineTask`                                               |
| mail      | `defineMail`                                                            |
| mcp       | `defineMcpTool`                                                         |
| auth      | `definePolicy`, `defineGate`                                            |
| panel     | 18 `definePanel*` descriptors                                           |
| ui        | `definePage`, `defineIsland`                                            |
| workflows | `defineWorkflow`                                                        |

~42 factories total. The convention is real but the factory idea has expanded to
cover things that are not app-facing constructs (panel descriptors, workflow
definitions with explicit names).

## 3. Non-factory public constructs

- **Config sections** (`src/config/*.ts`) for server, database, auth, cache, kv,
  storage, search, mail, events, jobs, mcp, panel, modules, client.
- **Plain React exports** in `ui-kit` (explicitly "no defineX").
- **The `client` singleton** and its hooks.
- **Provider adapters** (`installPgBossQueue`, `installResendTransport`).
- **Boot/runtime functions** (`bootAppFromRoot`, `createServer`, `bootApp`,
  `startWorker`, `initWorkflows`).
- **Testing harness** (`withApp`, `withBootedApp`, fakes).
- **Helpers** (redirect, collection, data paths, input coercion).

## 4. Naming consistency (Verified)

Consistent: `defineX` returns a definition; config sections are files; middleware
const names must end with `Middleware` (`http/src/middleware/define-middleware.ts`
header); models bind by const name.

Inconsistent:

- `defineConfig` does not validate despite its name (`core/src/config/define-config.ts:42-45`).
- `defineWorkflow` takes an explicit `name` instead of const identity
  (`workflows/src/definition/define-workflow.ts:38-40`).
- `defineService` returns a factory, not a definition record (`core/src/app/define-service.ts:15-17`).
- Two API styles for storage (singleton and value object).
- Some packages export types and values from the same barrel without separation.

## 5. Engine leakage into public types

- `auth`: `BetterAuthInstance` and `BetterAuthOptions` derived from Better Auth
  (`auth/src/server/instance.ts:30,192-195`; exported at `index.ts:143-147`).
- `workflows`: engine-derived structural aliases (`OwHandle`, `OwRunMeta`, …)
  (`workflows/src/index.ts:51-63`).
- `jobs-pg-boss`: `PGliteLike` (`jobs-pg-boss/src/index.ts:7-12`).
- `client`: Eden Treaty types flow through the `client` proxy (`client/src/client.ts:11`),
  though the public types are Kwiva-owned.

## 6. Findings

1. **No public/internal split.** Barrels expose composition internals; `getElysia`
   lets app code reach the sealed engine directly.
2. **One barrel per package, mostly flat.** No `@kwivajs/http/contract` style
   subpaths for the major domains (only `shared`).
3. **Discovery doubles as the registration API.** Additive arrays on `defineApp`
   are typed as `object[]` seams (`core/src/app/define-app.ts:18-44`), so the
   compiler cannot check that a controller is a controller.
4. **The `defineX` convention is used both for app-facing constructs and for
   infrastructure descriptors**, blurring what a developer is expected to write.
5. **No deprecation mechanism** (no `@deprecated` policy, no removal window).
6. **The API is pre-1.0 in practice** even though the versions say 1.0.0:
   `configureDatabase` is documented as a deprecated shim, panel is 0.0.1, and
   the working tree already breaks several documented APIs.

## 7. Direction

See `04-public-api/` for the greenfield proposal: a small app-facing surface,
explicit internal subpaths, typed unit unions instead of `object` seams, and an
API tiers policy.
