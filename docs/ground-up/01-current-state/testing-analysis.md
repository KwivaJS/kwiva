# Testing analysis (current state)

> Verified from the repository's test layout and package test files.

## 1. What exists

| Layer                          | Location                                | Count                             | How it runs                                                     |
| ------------------------------ | --------------------------------------- | --------------------------------- | --------------------------------------------------------------- |
| Package unit/integration tests | `packages/*/src/**/*.test.ts(x)`        | 211 test files across 18 packages | `bun run workspace test` → `bun test` per package               |
| Architectural gates            | `test/functionality/`                   | 17 files                          | `bun test test/functionality/ --path-ignore-patterns="archive"` |
| Example apps                   | `examples/*`                            | 4 apps                            | typecheck + test via `ci-validate.ts`                           |
| Benchmarks                     | `bench/`                                | harness + stored results          | `bun run bench` (bombardier required)                           |
| Type-level tests               | `data/src/tests/types`, `ui` type tests | 2 suites + UI types               | same `bun test`                                                 |
| Integration suites             | `data/src/tests/integration`            | 14                                | PGlite-backed                                                   |

## 2. The functionality gates (Verified)

| Gate                                | Guards                                |
| ----------------------------------- | ------------------------------------- |
| `engine-imports.test.ts`            | Engine seals                          |
| `graph.test.ts`                     | Acyclic graph, core root, unused deps |
| `barrel-surface.test.ts` + snapshot | Public exports (additive-only)        |
| `size-budget.test.ts` + baseline    | File ≤400 lines, function ≤80 lines   |
| `folder-convention.test.ts`         | `index.ts` per domain folder          |
| `definex-surface.test.ts`           | defineX pairing                       |
| `bundle-split.test.ts`              | Package split invariants              |
| `browser-imports.test.ts`           | Browser-safe entries                  |
| `router-matcher.test.ts`            | Route precedence                      |
| `ssr-route-pipeline.test.ts`        | SSR pipeline                          |
| `api-reference.test.ts`             | Generated API reference drift         |
| `bun-native.test.ts`                | Bun-native usage                      |
| `codegen-manifest.test.ts`          | Generated manifest                    |

This is an unusually strong architectural test suite for a project of this size:
seals, graph, exports, budgets and folder conventions are machine-enforced.

## 3. Strengths

- Real integration tests for data (PGlite) and for the app boot/harness.
- Examples are part of CI.
- Architectural invariants are tested, not just documented.
- `@kwivajs/testing` provides in-process app testing with fakes (queue, events, mail, storage).
- Shutdown and multi-app isolation have dedicated tests in the harness.

## 4. Gaps (Verified)

1. **No type-level gate for inference contracts.** Barrel snapshots check symbol
   names, not types. Route → client inference, model row/input types and context
   extension can silently degrade.
2. **No coverage measurement anywhere.** There is no coverage config or report.
3. **No end-to-end browser hydration test** for the UI router/SSR/islands.
4. **Weak test density in presentation packages**: `ui-kit` has 2 test files for
   ~110 source files; `panel` 5; `mail-resend` 1.
5. **No load/soak tests** in CI; benchmarks are manual.
6. **No fuzz/property tests** for parsers (query string, cookies, dot paths, migration SQL).
7. **Flakiness policy absent**: tests share process-global state reset by
   `global-resets.ts`, a catalogue of singletons; parallel test files may interact.
8. **The benchmark harness requires an external binary** (bombardier), so it is not reproducible in CI by default.
9. **No test for the documented dual pipeline**: the same route exercised through
   HTTP and WS would reveal the missing authorization in the WS path.

## 5. Assessment

Testing is above average for a framework at this stage, especially the
architectural gates. The main risks are the absence of type-level contracts and
coverage, the thin UI-kit coverage, and the reliance on process-global resets.
The greenfield proposal (`05-infrastructure/testing.md`) keeps the gates and adds
type tests, coverage floors, and in-process HTTP/WS parity tests.
