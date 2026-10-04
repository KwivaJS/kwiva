# Engine Migration — Verification Gates

Gate = commands that must pass before moving to the next phase. The old
Hono-based gates are superseded: **no `hono`, `nitropack`, `h3`, `rou3`,
`crossws`, or `unstorage` anywhere in the migrated surface.**

## Phase 1 Gate (Plan + ADRs + Schema)

```bash
# Plan bundle reflects defineX/oRPC/Bun direction (no Hono in plan)
grep -rn "hono\|Hono" .opencode/plans/
# Expect: no matches (stale Hono text removed)

# ADRs written in MADR format
ls docs/framework/adr/0026*.md docs/framework/adr/0027*.md docs/framework/adr/0028*.md
# Expect: 3 files exist

ls docs/framework/adr/0029*.md docs/framework/adr/0030*.md docs/framework/adr/0031*.md docs/framework/adr/0032*.md
# Expect: 4 files exist

# Schema compiles (reduced to contract-schema surface)
bun run check -p packages/schema

# No old IR / Field DSL / Relation DSL exports remain
grep -rn "ModelIR\|IR_VERSION\|makeFieldApi\|makeRelationApi\|makeValidationChain" packages/schema/src/
# Expect: no output (removed)
```

## Phase 2 Gate (Data Layer)

```bash
# MikroORM adapter compiles
bun run check -p packages/data

# defineModel works with the new entity pattern
bun test packages/data

# No Drizzle imports remain
grep -rn "drizzle-orm\|drizzle-kit" packages/data/src/
# Expect: no output

# MikroORM entity sync works
# (manual check: defineModel → entity schema → schema generator → SQL)
```

## Phase 3 Gate (API Runtime — oRPC)

```bash
# @kwiva/http compiles on the oRPC runtime
bun run check -p packages/http

# No Nitro/h3/rou3 imports remain
grep -rn "nitropack\|from ['\"]h3\|from ['\"]rou3" packages/http/src/
# Expect: no output

# No Hono imports anywhere (explicit exclusion)
grep -rn "from ['\"]hono\|@hono/" packages/*/src/
# Expect: no output

# No unstorage/crossws imports remain
grep -rn "unstorage\|crossws" packages/http/src/
# Expect: no output

# defineProcedure / defineController / defineApp tests pass
bun test packages/http

# oRPC dispatcher boots via Bun.serve (manual check: app serves /rpc + SSR)
```

## Phase 4 Gate (Client + React)

```bash
# oRPC client compiles (defineClient present)
bun run check -p packages/client

# createClient is fully renamed to defineClient
grep -rn "createClient" packages/client/src/ packages/react/src/
# Expect: no output (or only internal @orpc/client factory aliased away)

# React hooks compile against oRPC TanStack Query utils
bun run check -p packages/react

# Type inference works end-to-end
# (manual check: procedure/contract → defineClient → hook → component)
```

## Phase 5 Gate (Vite + SSR Pages)

```bash
# @kwiva/vite package exists
ls packages/vite/src/
# Expect: directory with source files

# @kwiva/vite compiles
bun run check -p packages/vite

# Vite engine imports confined to @kwiva/vite
grep -rn "from ['\"]vite\|vite-plugin" packages/*/src/ --include="*.ts" -l | grep -v "packages/vite/"
# Expect: no output

# SSR integration test passes (streaming + dehydration)
bun test packages/vite packages/react

# Dev SSR run + prod build both serve the example (manual/E2E check)
```

## Phase 6 Gate (Supporting Engines)

```bash
# Auth compiles with the web-standard auth slot (no Hono)
bun run check -p packages/auth

# evlog compiles and backs @kwiva/core logger
bun run check -p packages/core

# defineService / defineJob / defineEvent exist
grep -rn "defineService" packages/services/src/
grep -rn "defineJob" packages/queue/src/
grep -rn "defineEvent" packages/events/src/

# definePolicy/Gate, defineMcpTool, defineStudioScreen exist
grep -rn "definePolicy\|defineGate" packages/core/src/
grep -rn "defineMcpTool" packages/mcp/src/
grep -rn "defineStudioScreen" packages/studio/src/

# Files/email packages exist
ls packages/files/src/ packages/email/src/
# Expect: directory with source files

# Phosphor Icons in UI
grep -rn "phosphor" packages/ui/src/
# Expect: matches found (icon imports/usage)

# CLI generators produce valid output
bun test packages/cli
```

## Phase 7 Gate (Integration)

```bash
# Example app boots and serves via Bun.serve
cd examples/01-todo-app && bun run build
cd examples/01-todo-app && bun test

# Testing harness works
bun test packages/testing

# ADR statuses + ENGINE_OWNERS updated
grep -n "@orpc\|mikro-orm\|evlog\|vite" test/functionality/no-engine-imports.test.ts
# Expect: matches found
```

## Phase 8 Gate (Full Verification)

```bash
# Full typecheck across all packages
bun run check

# All tests pass
bun test

# No old engine imports anywhere
grep -rn "nitropack\|drizzle-orm\|from ['\"]h3\|crossws\|unstorage\|logtape" packages/*/src/
# Expect: no output

# No Hono anywhere (explicit exclusion, final sweep)
grep -rn "hono" packages/*/src/ test/package.json package.json
# Expect: no output

# Dependency graph still acyclic
bun test test/functionality/graph.test.ts

# Example app e2e (Bun.serve boot, oRPC procedures, SSR pages, persistence)
cd examples/01-todo-app && bash smoke.sh
```