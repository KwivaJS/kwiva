# AGENTS.md — Kwiva contributor & agent conventions

This repository is the implementation of the Kwiva framework. The specification
lives in the docset under `docs/framework/`. The engineering conventions are in
`docs/engineering-coding-standard.md`; archived research rationale is kept under
`docs/research/`. The current execution plan (R0 guardrails, R1 refactor,
R2 catalog completion, R4 CLI track) is `docs/r1-r2-r3.md` — check it before
starting work.

## Milestones

Milestones run from M0 (foundation) through M11 (data platform: storage,
cache/KV, search in `@kwivajs/data`, MCP); M12 (derivation — `@kwivajs/panel` and
`@kwivajs/ui-kit`) is next. Batch numbering is reintroduced when implementation
begins; until then, reference the docset section that owns the change.

## Hard rules

- **App code imports only `@kwivajs/*`.** Any engine beneath the framework
  (Elysia, Eden, TanStack Query, Kysely, PGLite, Bun.SQL, evlog, Keyv v6,
  files-sdk v3, `@modelcontextprotocol/server` v2, and any engine added later)
  is imported only inside the single `@kwivajs/*` package that wraps it
  (ADR-0009, ADR-0001–0004, ADR-0010–0012, ADR-0018–0021). Postgres FTS is not
  a separate engine: it lives in the only SQL-writing package, `@kwivajs/data`
  (ADR-0020). Enforced by the engine-seal gate
  (`test/functionality/engine-imports.test.ts`).
- **Every app-facing construct is a `defineX` factory** (ADR-0009). A new
  public construct ships a `defineX` plus a `make:` generator; that is the
  definition of done.
- **The `@kwivajs/*` package dependency graph is strictly acyclic** (ADR-0009).
  Do not introduce a package dependency that closes a cycle; the graph gate
  in `test/functionality/graph.test.ts` enforces it.
- **The model IR is frozen additive-only.** Consumers build against the
  exported contract; changing its core shape requires an ADR amendment.

## Tooling

- Runtime and package manager: **Bun** (`bun install`, `bun test`, `bun x <tool>`).
- Toolchain: the `kwiva` CLI owns dev, build, and test on the Bun runtime;
  until the toolchain lands, lean on plain `bun` commands at the repo root.
- Repo orchestration: root scripts drive the gate (`bun run workspace
<build|test|typecheck|lint>` loops every package; `bun run ci` runs the full
  pipeline). `.moon/` was removed — it targeted the pre-1.0 schema and could
  not be parsed by moon ≥1.0. `scripts/workspace.ts` and `scripts/ci-validate.ts`
  are the single toolchain. Internal `@kwivajs/*` deps use `workspace:*`.

## Gates

`bun run ci` is the pre-merge gate (typecheck → per-package tests → build →
functionality suite). The functionality suite runs as:

```bash
bun test test/functionality/ --path-ignore-patterns="archive"
```

| Gate                        | Guards                                                                                                                |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `engine-imports.test.ts`    | Engine seals — an engine is imported only by the owning `@kwivajs/*` package.                                         |
| `graph.test.ts`             | `@kwivajs/*` graph acyclic; core has zero `@kwivajs/*` deps; no unused runtime deps (`KNOWN_UNUSED` may only shrink). |
| `barrel-surface.test.ts`    | Public barrel export snapshot (R1 is additive-only).                                                                  |
| `size-budget.test.ts`       | File ≤400 lines, non-test function ≤80 lines, against a committed baseline that may only shrink.                      |
| `folder-convention.test.ts` | Every domain folder under `src` has an `index.ts`.                                                                    |

## Conventions

- Strict TypeScript: `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`
  from the root `tsconfig.json`.
- Provider adapters are config-selected, not app-facing constructs. Use
  `src/config/*.ts` to name a driver and its env/secret keys; keep engine
  builders internal (`createX`/installers) and never export a provider
  adapter as `defineX`.
- One package per concern; independent semver via changesets once packages are
  re-created. Publish to the public npm registry under `@kwivajs/*`.
- Logging goes through `@kwivajs/core`'s logger (evlog-backed, ADR-0004) — never
  ad-hoc `console.log` in framework runtime code.
- Models, controllers, middleware, services, commands, MCP tools
  (`defineMcpTool`, `src/app/mcp/tools/`), and pages are declared with
  `defineX` factories in their default folders and discovered by `defineApp`
  (ADR-0013, ADR-0021); configuration (including `cache`, `kv`, `storage`,
  `search`, and `mcp` sections), layouts, and the typed client are plain
  sections/folders (`src/config/*.ts`, `src/ui/layouts/`, `client`
  singleton), not factories.
- Feature modules mirror the app tree under `src/modules/<scope>/` with one
  `module.ts` per scope (`defineModule`, ADR-0108). Model, policy, gate and
  event names stay globally unique; controller route ids and service keys are
  scoped. `kwiva make:module <scope>` and `--module <scope>` scaffold module
  units.
