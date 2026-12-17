# @kwivajs/workflows

## 1.0.0

### Major Changes

- Promote `@kwivajs/workflows` to 1.0.0 alongside the framework packages. The
  durable workflow surface (`defineWorkflow`, discovery, Postgres-backed worker
  and graceful shutdown) is frozen as a stable package contract; the
  OpenWorkflow engine and its driver stay sealed inside the package.

### Minor Changes

- 4443d2e: Add `@kwivajs/workflows`: durable, resumable workflows backed by OpenWorkflow
  (ADR-0140). `defineWorkflow` ships with `kwiva make:workflow` and discovery
  from `src/app/workflows/`; the runtime initializes explicitly from
  `src/config/workflows.ts` (Postgres only — no SQLite backend), and
  `kwiva workflows:work` runs a Postgres-backed worker with graceful shutdown.
  `@kwivajs/core` learns the `workflows` unit kind and additive app registration;
  `@kwivajs/testing` validates the config section; `@kwivajs/cli` gains the worker
  command and generator. The OpenWorkflow engine and its Postgres driver are
  sealed inside `@kwivajs/workflows`, and the test harness uses an in-memory
  backend fake instead of any SQLite storage.

### Patch Changes

- Update all runtime and toolchain package pins to their latest versions.
  `@elysia/eden` moves to `2.0.0-rc.2` to match the Elysia 2 RC server line;
  the Elysia and OpenAPI RC pins remain ahead of their 1.x `latest` tags.
  Transitive `cross-spawn` and `ws` were explicitly upgraded to clear all
  reported advisories. TypeScript stays on 6.0.3: v7 removes the compiler
  API used by Kwiva's functionality gates.
- Updated dependencies
- Updated dependencies [6badfb6]
- Updated dependencies [0070b41]
- Updated dependencies [76fa9eb]
- Updated dependencies [911ae72]
- Updated dependencies [7279845]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [aeec933]
- Updated dependencies [ca040b2]
- Updated dependencies [e54653a]
- Updated dependencies [66db855]
- Updated dependencies [66db855]
- Updated dependencies [b13a0cb]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [e4210f4]
- Updated dependencies [e4210f4]
- Updated dependencies
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [86c427a]
- Updated dependencies [170b6d2]
- Updated dependencies [4443d2e]
  - @kwivajs/core@1.0.0
