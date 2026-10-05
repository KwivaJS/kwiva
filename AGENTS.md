# AGENTS.md — Kwiva contributor & agent conventions

This repository is the implementation of the Kwiva framework. The specification
lives in the docset under `docs/framework/`. The engineering conventions are in
`docs/engineering-coding-standard.md`; archived research rationale is kept under
`docs/research/`. The repository is at a planning-only root until implementation
begins at milestone M0.

## Milestones

Milestones run from M0 (foundation) to M8 (release candidate). Batch numbering
is reintroduced when implementation begins; until then, reference the docset
section that owns the change.

## Hard rules

- **App code imports only `@kwiva/*`.** Any engine beneath the framework
  (Elysia, Eden, TanStack Query, Kysely, PGLite, Bun.SQL, evlog, and any engine added
  later) is
  imported only inside the single `@kwiva/*` package that wraps it (ADR-0009,
  ADR-0001–0004, ADR-0010–0012). Enforced by the engine-seal gate
  (`test/functionality/engine-imports.test.ts`).
- **Every app-facing construct is a `defineX` factory** (ADR-0009). A new
  public construct ships a `defineX` plus a `make:` generator; that is the
  definition of done.
- **The `@kwiva/*` package dependency graph is strictly acyclic** (ADR-0009).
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
  pipeline). The `.moon/` config is parked — it targets the pre-1.0 schema and
  fails to parse with installed moon ≥1.0; revive or drop it before relying on
  moon.

## Conventions

- Strict TypeScript: `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`
  from the root `tsconfig.json`.
- One package per concern; independent semver via changesets once packages are
  re-created. Publish to the public npm registry under `@kwiva/*`.
- Logging goes through `@kwiva/core`'s logger (evlog-backed, ADR-0004) — never
  ad-hoc `console.log` in framework runtime code.
- Models, controllers, middleware, services, commands, and pages are declared
  with `defineX` factories in their default folders and discovered by
  `defineApp` (ADR-0013); configuration, layouts, and the typed client are
  plain sections/folders (`src/config/*.ts`, `src/ui/layouts/`, `client`
  singleton), not factories.
