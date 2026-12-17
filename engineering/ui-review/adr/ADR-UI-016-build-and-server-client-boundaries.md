# ADR-UI-016 — Build and server/client boundaries

Status: Accepted (reaffirms ADR-0009/ADR-0012 browser-safe subpaths)

## Context

Bun.build lives in `@kwivajs/cli`; `@kwivajs/ui` ships two entries (`.` and
`./server`). Browser-reachable code must not import the root `@kwivajs/core`
barrel; React is sealed to UI packages. The root UI barrel still re-exports the
server render pipeline (`renderRoute`, `streamPage`, …), which imports
`@kwivajs/http/shared`.

## Problem

How to guarantee that server-only code and secrets never enter the browser
bundle?

## Constraints

No new engine, no new package without an ADR, browser-parseable root barrel,
Bun-native bundling.

## Considered options

1. Conventions and review only.
2. Current gates (engine imports, browser imports, subpath exports).
3. Gates plus an explicit `server-only` marker module and a render/browser split.

## Decision

Option 3. Add `internal/server-only.ts`, a module that throws when evaluated in
a browser build; server-only modules import it. Split `render/index.ts` into
browser-safe document/asset helpers and the server pipeline behind `./server`
(or a `./render/server` subpath). Keep the existing functionality gates and
extend the browser-imports scan to built bundles (assert no `bun:`/`node:`
builtins and no `process.env` secrets in page chunks).

## Rationale

Path allowlists drift; a marker fails at build/import time and is self-documenting.

## Consequences

- Importing a server module from a page component fails fast.
- The root barrel no longer carries the SSR pipeline.

## Rejected alternatives

1 (drift), 2 (already missed the pipeline in the root barrel).

## Migration migration

Deep imports of `render/route` from the root barrel are replaced by `@kwivajs/ui/server`; barrel-surface changes are additive/removal-gated by the snapshot at the next major.
