---
title: ADR-0005 — Vite as the project toolchain (WITHDRAWN)
status: Withdrawn
date: 2026-09-19
scope: @kwivajs/vite, kwiva CLI
---

# ADR-0005 — Vite as the project toolchain (WITHDRAWN)

> **Withdrawn.** Vite is not the toolchain of record and `@kwivajs/vite` does
> not exist. The `kwiva` CLI owns the dev server, build orchestration, and
> test runner directly on the Bun runtime. The decision text below is kept for
> provenance only.

## Context

Development, build, and test flows share the same project realities: TypeScript
path aliases, `@kwivajs/*` package resolution, JSX handling for pages and client
components, and a fast iterate cycle. A separate dev server, bundler, and test
runner would each reconfigure the same project differently and drift from each
other.

## Decision

**Vite** is the toolchain of record for Kwiva: the dev server with HMR for UI
and client code, the production build pipeline, and the test runner. It is
wrapped as `@kwivajs/vite` and driven by the `kwiva` CLI (`kwiva dev`, `kwiva
build`, `kwiva test`) and by `defineApp` configuration. Bun remains the runtime
that executes both the dev server and the built production output (ADR-0011).
Vite is imported only inside `@kwivajs/vite`.

## Rationale

- A single configuration surface (`src/config/*.ts`, one section per file —
  ADR-0013) drives dev, build, and
  tests, so aliases and package mappings are defined once.
- HMR makes the client and UI loop tight while the server restart policy stays
  with the runtime layer where request handlers live.
- The CLI stays thin: it delegates to `@kwivajs/vite` and reports through
  `@kwivajs/core`'s logger.

## Consequences

- Project tooling is uniform across every Kwiva app and example.
- The build pipeline produces Bun-targeted output that the runtime serves
  without an extra adapter.
- Test infrastructure rides the same aliases and transforms as the app, so tests
  reflect reality.
