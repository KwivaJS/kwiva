# Kwiva

A batteries-included TypeScript application framework for Bun.

App code imports only `@kwiva/*`. Every app-facing construct is a `defineX`
factory paired with a `make:*` generator; engines stay sealed behind their
wrapper packages. The specification lives in `docs/framework/`, engineering
conventions in `docs/engineering-coding-standard.md`, and archived research in
`docs/research/`.

## Quick start

```bash
bun add @kwiva/cli
bun x kwiva new my-app
cd my-app
bun install
bun run dev          # http://localhost:3000
bun run test         # in-process HTTP tests
```

The scaffold is runnable without edits: it ships dependencies, a strict
`tsconfig.json`, `bootstrap/app.ts`, `bootstrap/server.ts`, a welcome
controller, a first passing test, and a README.

## Reading order

1. `docs/framework/README.md` — the docset directory guide
2. `docs/framework/api-reference.md` — generated public API index
3. `docs/framework/migration-guide.md` — 0.x → 1.0 upgrade checklist
4. `docs/framework/dependency-injection.md` — boot singletons and resolvers
5. `docs/framework/deployment.md` — Bun-first deployment, health and shutdown
6. `docs/framework/01-executive-summary.md` · `03-architecture-overview.md` · `04-stack-decision.md`
7. `docs/framework/07-feature-catalog.md` · `08-use-cases.md` · `project-structure.md`

## Status

The v1 contract is complete: the readiness scorecard has zero blockers, the
packed CLI and a fresh scaffold are verified end to end, the ORM scope and
deployment path are documented, and the migration guide covers 0.x → 1.0.
Framework packages release together at `1.0.0`; optional adapters remain 0.x
until a maturity review. Milestones run M0–M11 with M12 (Studio/ui-kit)
deferred; ADRs are allocated through ADR-0139 by the registry in
`docs/framework/adr/ADR-0025-adr-numbering-registry.md`.

No public performance-parity claim is made. The Kwiva-only benchmark harness
lives in `bench/` (`bun run bench`) and records versions, platform and ranges;
see `engineering/v1-readiness/23-performance-benchmark-plan.md`.

## Development

Bun is the runtime and package manager. `bun run ci` is the pre-merge gate
(typecheck, lint, tests, examples, build, functionality suite). Release probes
run separately: `bun run verify:pack` and `bun run verify:scaffold`. See
`AGENTS.md` for contributor conventions and `engineering/v1-readiness/` for
the v1 assessment and evidence.
