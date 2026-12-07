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
3. `docs/framework/dependency-injection.md` — boot singletons and resolvers
4. `docs/framework/01-executive-summary.md` · `03-architecture-overview.md` · `04-stack-decision.md`
5. `docs/framework/07-feature-catalog.md` · `08-use-cases.md` · `project-structure.md`

## Status

Implementation has passed the pre-v1 integrity gates: packed packages install
and run, the app-owned database and coordinated shutdown are tested, and the
CLI scaffold is verified from tarballs (`bun run verify:scaffold`). Milestones
run M0–M11 with M12 (Studio/ui-kit) next; ADRs are allocated through ADR-0139
by the registry in `docs/framework/adr/ADR-0025-adr-numbering-registry.md`.

## Development

Bun is the runtime and package manager. `bun run ci` is the pre-merge gate
(typecheck, lint, tests, examples, build, functionality suite). Release probes
run separately: `bun run verify:pack` and `bun run verify:scaffold`. See
`AGENTS.md` for contributor conventions and `engineering/v1-readiness/` for
the v1 assessment and evidence.
