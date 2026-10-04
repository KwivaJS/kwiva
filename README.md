# Kwiva

A batteries-included TypeScript application framework.

This repository is the implementation of the Kwiva architecture. The
specification lives in `docs/framework/`. The workspace is at the planning
stage; research rationale from the predecessor workspace is preserved under
`docs/research/`. Implementation begins at milestone M0.

## Reading order

1. `docs/framework/README.md` — the docset directory guide
2. `docs/framework/01-executive-summary.md` · `03-architecture-overview.md` · `04-stack-decision.md`
3. `docs/framework/07-feature-catalog.md` · `08-use-cases.md` · `project-structure.md`

## Core rule

> App code imports only `@kwiva/*`. Every app-facing construct is a `defineX`
> factory. Engines are sealed internals behind their wrapper packages.

## Status

Specification: greenfield docset written (`docs/framework/`, ADR-0001–0014).
Implementation begins at milestone M0 (foundation); milestones run through M8
(release candidate). See `AGENTS.md` for conventions.