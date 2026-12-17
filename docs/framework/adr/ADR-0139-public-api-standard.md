---
title: ADR-0139 — Public API standard and request-context contract
status: Accepted
date: 2026-12-06
scope: @kwivajs/core, @kwivajs/http, @kwivajs/cli, docs
---

# ADR-0139 — Public API standard and request-context contract

## Context

The framework gates 23 `defineX` factories through an exact-match allowlist and
a barrel-surface snapshot, but there is no single reference that tells an app
which factory to use, what it returns, which `make:*` generates it, or where it
lives. `AppDefinition`'s unit seams are empty interfaces (`{}`), which accept
primitives and give no autocomplete. Query values are typed as strings at the
request level and as `unknown` in validated input, while the builder casts the
Elysia record to `Record<string, string>`. There is no HTML response helper even
though pages and mail already escape HTML through `@kwivajs/core/html`.

## Decision

D1 — **Factory admission test** (codified as an amendment to ADR-0009): a new
app-facing construct gets a `defineX` only when it has an app-facing
declaration, runtime semantics, a `kwiva make:*` generator and a default
folder. Otherwise it is a type or a `configureX`/config section.
`defineConfig` and `defineContract` are named exceptions: a config section and
a plain module respectively. `defineApp`, `defineRoute`, `defineIsland` and
`defineSubscriber` are grandfathered composites (ADR-0009 amendment).

D2 — **Generated reference.** `docs/framework/api-reference.md` is produced by
`scripts/api-reference.ts` from two sources: the committed barrel snapshot
(the export index, fully generated) and a curated construct table validated
against the `defineX` allowlist and the `make:*` registry. `bun run
api:reference --check` fails when the checked-in file is stale. Signatures are
curated, not inferred from TypeScript; the document says so in its header.

D3 — **Typed unit seams.** The opaque registration seams in
`core/src/app/define-app.ts` are non-empty structural types (`object`, or a
callable shape where the unit is a function). Core stays dependency-free; the
owning package still defines the rich contract. Empty interfaces are no longer
an acceptable seam.

D4 — **Query contract.** `QueryValue = string | string[]`,
`QueryValues = Record<string, QueryValue>` live in `@kwivajs/core`. The raw
request context (`ctx.query`) and the Elysia adapter seam use that shape;
`ctx.input.query` remains `Record<string, unknown>` because a route's Standard
Schema may parse a value into any type. No `as Record<string, string>` cast
remains in `buildCtx`. This is a type-level widening; strict consumers that
assumed every raw query value is a string must narrow. The pinned Elysia beta
currently collapses a repeated key to its last value; the type admits arrays
so an adapter or later host can surface every value without another public
type change. A server-level test pins the current behavior.

D5 — **`ctx.html`.** `HttpContext` gains `html(body, init?)` alongside `json`
and `text`, returning an HTML response with `text/html; charset=utf-8`. It is
for simple handlers and generated scaffolds; structured UI stays in
`@kwivajs/ui`.

D6 — **`ctx.services` is not a request member.** Services live on the app
context (`ctx.context.services`, or `loadService()`); listeners receive the
app context as `ctx.ctx` (ADR-0138 D5). Docs and generated examples use those
spellings.

## Consequences

- A single admission test decides future public constructs, and the barrel
  allowlist plus the generated reference keep the catalog reviewable.
- Query consumers get a truthful type; the only migration is adding a narrow
  where a string was assumed.
- `ctx.html` removes the need for ad-hoc `Response` construction in the
  simplest scaffold, without adding a template engine.
- No new package, no new engine, no model-IR change, no runtime rewrite.
