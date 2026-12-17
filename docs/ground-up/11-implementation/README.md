# Implementation program

> How the greenfield architecture becomes code. This section is the operating
> manual for the implementation waves; the architecture itself is documented in
> `docs/ground-up/03-*` through `07-*`.

## 1. Preconditions (checked before any edit)

- [x] Working tree archived to an external backup.
- [x] Baseline `bun run ci` executed and its result recorded.
- [ ] The working tree's uncommitted changes are understood (they are the user's).
- [ ] No destructive git operation (`reset --hard`, `checkout --`, `clean`) is run.

## 2. Ground rules

1. **No destructive git operations.** Ever.
2. **One owner per path.** Each implementation agent owns a package subtree
   (`packages/<name>/src/**`). Root files, `package.json`, `test/functionality/`
   and docs are owned by the integrator (me).
3. **No cross-package edits by an agent.** If a change needs another package,
   the agent reports it; the integrator applies it.
4. **Every task ends green for its package**: `bun test` in the package and
   `bun run typecheck` for the package.
5. **No stubs.** A feature is implemented, or it is not added.
6. **No engine types in public signatures.**
7. **Definition of done:** code + tests + types + docs updated + no new gate
   failures + a short report (files, tests, numbers, risks).

## 3. Parallelism protocol

```
Integrator (owns integration)
├─ Agent H (HTTP engine)     packages/http/src/**
├─ Agent K (Kernel/DI)       packages/core/src/**
├─ Agent D (Data fixes)      packages/data/src/**
└─ Agent S (Security/docs?)  only if paths are disjoint
```

Agents run in parallel only when their paths are disjoint. Shared files
(`packages/*/package.json`, root config, cross-package imports) are integrator-only.
After each wave: integrator runs the full gate, reconciles, and records results.

## 4. Waves

| Wave | Work packages                                                 | Parallel agents | Gate                        |
| ---- | ------------------------------------------------------------- | --------------- | --------------------------- |
| 0    | Baseline, archive, specs                                      | none            | CI result recorded          |
| 1    | HTTP foundation, runtime scope, data security/correctness     | H, K, D         | per-package tests + full CI |
| 2    | Kernel lifecycle/DI/modules, middleware/validation, relations | H, K, D         | full CI + benchmarks        |
| 3    | Background runtime, auth consolidation, cache/KV              | S, K, D         | full CI                     |
| 4    | Client/codegen/testing/CLI/products                           | as scoped       | full CI + scaffold          |

## 5. Acceptance commands

```bash
# per package
bun test packages/<name>
bunx tsc --noEmit -p packages/<name>/tsconfig.json   # or the package script

# full gate
bun run ci

# performance
bun run bench                 # existing harness
bun run bench:compare         # cross-framework harness (wave 1+)
```

## 6. Review protocol

The integrator reviews each agent's output against:

1. the wave spec (files, interfaces, acceptance),
2. the architecture principles (`03-greenfield-architecture/architectural-principles.md`),
3. no unrelated changes,
4. tests that fail without the change,
5. no new process-global state,
6. no engine leak.

## 7. Status

| Wave | Status   | Notes                                                                                                 |
| ---- | -------- | ----------------------------------------------------------------------------------------------------- |
| 0    | complete | `bun run ci` green before any edit (29/29 functionality); tree archived                               |
| 1    | complete | H/K/D integrated; full gate green; see `wave-1-report.md`                                             |
| 2    | complete | K2/H2/D2 integrated; full gate green; see `wave-2-report.md`                                          |
| 3    | complete | C3/S3/A3/E3 integrated; full gate green; see `wave-3-report.md`                                       |
| 4    | complete | J4/M4/U4/L4 integrated; full gate green; see `wave-4-report.md`                                       |
| 5    | complete | H5 integrated; Elysia removed from `@kwiva/http`; full gate green; see `wave-5-report.md`             |
| 6    | next     | Testing harness/test-script hygiene, CLI stubs, auto-REST decision, docs reconciliation, release gate |
