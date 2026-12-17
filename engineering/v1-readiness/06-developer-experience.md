# 06 — Developer experience: the 21-step journey

**Spec baseline:** [`docs/framework/project-structure.md`](../../docs/framework/project-structure.md),
[`docs/framework/07-feature-catalog.md`](../../docs/framework/07-feature-catalog.md),
[`docs/framework/cli-reference.md`](../../docs/framework/cli-reference.md)

This is a simulation of a new developer's path, with friction points grounded
in code. Steps rated ✓ (works), ⚠ (works with friction), ✗ (broken/missing).

| #   | Step                     | Rating | What actually happens                                                                                                                                | Friction                                                                                                                                         |
| --- | ------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Install Kwiva            | ⚠      | 19 scoped packages, independent semver, five at `0.0.1`                                                                                              | No "install this meta-package" story; version matrix unclear to newcomers                                                                        |
| 2   | Create a project         | ✗      | `kwiva new <name>` writes `package.json` with only dev/build/test, `bootstrap/app.ts`, 6 config files, empty folders (`cli/commands/app.ts:284-330`) | No `bootstrap/server.ts`, no `tsconfig.json`, no dependencies — **generated app is not runnable** (R-10)                                         |
| 3   | Understand structure     | ⚠      | Laravel-shaped folders from `project-structure.md`; discovery by folder                                                                              | `defineApp` unit seams are empty interfaces (`define-app.ts:18-35`), no IDE-visible list of units                                                |
| 4   | Configure                | ✓      | `defineConfig`, `src/config/*.ts`, `env()` overrides, 10 sections validated by boot seam                                                             | `configureX` vs `defineX` naming needs a published rule (coding standard rule 6)                                                                 |
| 5   | Initialize app           | ⚠      | `defineApp({...})` + `createKernel` + `bootAppFromRoot`                                                                                              | Three distinct concepts (definition, kernel, server); no single `createApp()` convenience                                                        |
| 6   | Register modules/plugins | ⚠      | Convention discovery + additive arrays; Elysia `mount()` internal                                                                                    | No plugin contract with isolation/metadata; community integration story thin                                                                     |
| 7   | Define routes            | ✓      | `defineController({ routes: api => ... })`, named routes, groups, prefixes                                                                           | Route ids derived by verb+counter unless named; duplicate-id error observed in bench harness until names supplied                                |
| 8   | Controllers              | ✓      | `defineController` builder, contract typing                                                                                                          | Class vs functional choice is clear enough                                                                                                       |
| 9   | Services                 | ⚠      | `defineService`, const name must end in `Service`, boot-instantiated                                                                                 | `loadService` needs ambient scope or explicit app context; error messages are good (`define-service.ts:110-122`) but the mental model is unusual |
| 10  | Inject dependencies      | ⚠      | `ctx.services` **does not exist** on `HttpContext`; use `loadService()` or `ctx.context.services`                                                    | Discovered during benchmarking: a natural `ctx.services.X` guess returns `undefined` (R-09)                                                      |
| 11  | Middleware               | ✓      | `defineMiddleware(async (ctx, next) => ...)`, groups, CORS/CSRF/rate-limit                                                                           | Post-`next()` logic explicitly unsupported; must use `afterHandle`                                                                               |
| 12  | Validate requests        | ⚠      | `input` Standard Schema, per-part body/query/params/headers/cookie                                                                                   | Schema introspection (`splitInput`) repeated per request; error shape is Kwiva-owned and clear                                                   |
| 13  | Typed context            | ⚠      | `HttpContext` additive via `RequestContextWith<T>`                                                                                                   | `query` typed `Record<string,string>` on ctx but `Record<string,unknown>` in `HttpInput` (`pipeline/context.ts:32-60,283`) — inconsistent        |
| 14  | Return responses         | ✓      | `ctx.json/text/noContent/redirect/stream`, staged headers                                                                                            | `applyHeaders` clones the Response whenever headers are staged (R-07)                                                                            |
| 15  | Models                   | ✓      | `defineModel(f => ({...}), options)` infers row/input types                                                                                          | Cast/accessor/mutator/global-scope surface is large for a first model                                                                            |
| 16  | Query DB                 | ⚠      | Fluent builder + relations + transactions; Kysely compiler                                                                                           | `configureDatabase()` sets a module-level ambient DB (`dialect/kysely.ts:83-114`) — surprising for explicit-init architecture (R-03)             |
| 17  | Errors                   | ✓      | `KwivaError` codes, `toErrorResponse`, request-id propagation                                                                                        | Error response shape is consistent across hooks and error paths                                                                                  |
| 18  | Tests                    | ⚠      | `withApp`, `createTestClient`, `bootAppFromRoot`; no port needed                                                                                     | Nested `withApp` throws; no `get/post` verb helpers; generated test is `expect(true).toBe(true)` (R-10/R-11)                                     |
| 19  | Dev mode                 | ✓      | `kwiva dev` supervisor, 250 ms poll, SSE rebuild, respawn                                                                                            | Polls via `Bun.Glob`+stat because Bun 1.4 has no `watch` global (`commands/dev.ts:52-56`)                                                        |
| 20  | Production build         | ✓      | `kwiva build` → `dist/client`, `Bun.build` splitting + CSS                                                                                           | Repo-level `bun run ci` does not run lint or examples (R-05)                                                                                     |
| 21  | Deploy                   | ✗/⚠    | Bun server + built client; no deployment presets or guide                                                                                            | No documented target matrix; deliberately Bun-first (R-13 is about guidance, not portability)                                                    |

## The three biggest DX problems

### A. The first five minutes are broken

`kwiva create` produces a directory that cannot start. A developer who follows
the generated `package.json` scripts gets `dev: kwiva dev` with no server
entrypoint and no dependencies. This is the single highest-leverage DX fix
(R-10) and it is a P1 despite being "just" tooling: it determines whether
anyone reaches step 7.

### B. Three concepts where one would do

`defineApp` (definition) → `createKernel` (composition) → `bootAppFromRoot`
(server) is a clean separation internally, but there is no documented path that
says "for most apps, call this". The examples use different combinations
(`helpdesk-app` uses the shared seam; `todo-app-m3` hand-assembles). Publish a
single recommended bootstrap and treat the others as advanced seams (R-09).

### C. Documentation is the stale surface

Root README says "planning stage"; generator count is wrong in the plan doc;
`-h` is documented but not globally parsed; ADR registry omits four accepted
ADRs. None of these break runtime, but they break trust — a developer cannot
tell which document is authoritative. A docs-reconciliation batch (R-10) is
required before v1.

## What is genuinely delightful already

- `defineX` consistency across 23 constructs with a gate that prevents drift.
- Error messages that name the exact recovery action (`loadService`,
  `configureDatabase`, middleware group resolution).
- In-process test harness that boots the whole app without opening a port.
- `make:*` generators writing into documented default folders, with `--dry-run`.
- Auto-REST from model IR plus OpenAPI/Scalar in the helpdesk example.
- One shared boot seam used by dev, tests, and production examples.

## Acceptance criteria for v1 DX

1. `bunx @kwivajs/cli new my-app && cd my-app && bun install && bun run dev`
   serves a page without manual edits.
2. A documented "standard bootstrap" contains exactly one recommended call path.
3. `kwiva -h`, `kwiva help`, `kwiva list` behave as documented.
4. Root README, CLI reference, ADR registry and generator count match code.
5. Generated tests assert generated behavior, not `expect(true).toBe(true)`.

Cross-references: [07-public-api-audit.md](07-public-api-audit.md),
[17-cli-and-tooling.md](17-cli-and-tooling.md),
[18-testing-strategy.md](18-testing-strategy.md).
