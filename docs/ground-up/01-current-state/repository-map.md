# Repository map (current state)

> Verified from the working tree, 2026-12-10.

## Top level

| Path                              | Contents                                                                                                                    | Notes                                                        |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `packages/`                       | 18 `@kwivajs/*` packages                                                                                                    | The framework. Bun workspaces.                               |
| `examples/`                       | `helpdesk-app`, `todo-app-m2`, `todo-app-m3`, `todo-app-m4-m7`                                                              | Four example apps; `ci` typechecks/tests those with scripts. |
| `test/functionality/`             | 17 gate tests + snapshots/baselines                                                                                         | Cross-package architectural gates.                           |
| `bench/`                          | `run.ts`, `app.ts`, stored JSON/MD results, `public/`                                                                       | Kwiva-only benchmark harness (bombardier).                   |
| `scripts/`                        | `workspace.ts`, `ci-validate.ts`, `api-reference.ts`, `verify-cli-pack.ts`, `verify-scaffold.ts`                            | Repo orchestration and verification.                         |
| `docs/`                           | `framework/`, `features/`, `integrations/`, `phases/`, `plans/`, `research/`, `example/`, plans, `ground-up/` (this docset) | Specification and planning history.                          |
| `engineering/`                    | `v1-readiness/`                                                                                                             | Prior assessment layer (independent of this docset).         |
| `archive/`                        | Retired material                                                                                                            | Excluded from functionality tests.                           |
| `.changeset/`                     | Changesets                                                                                                                  | Many files currently deleted in the working tree.            |
| `.github/`, `.husky/`, `.agents/` | CI, hooks, agent config                                                                                                     |                                                              |

## Root files

| File                                                                                        | Purpose                                                                                                                                 |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                                                                              | Workspace root; scripts `workspace/build/test/typecheck/lint/ci/bench`, `verify:pack`, `verify:scaffold`, `api:reference`. Bun 1.4.0.   |
| `bun.lock`                                                                                  | Lockfile.                                                                                                                               |
| `tsconfig.json`                                                                             | Strict, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `moduleResolution: bundler`, `customConditions: ["bun"]`, `types: ["bun"]`. |
| `tsconfig.package.json`                                                                     | Per-package build config (declaration + sourcemaps to `dist/`).                                                                         |
| `build.ts`                                                                                  | Shared per-package build script (tsc).                                                                                                  |
| `AGENTS.md`                                                                                 | Contributor rules: engine seals, defineX, acyclic graph, frozen IR.                                                                     |
| `README.md`, `TODO.md`, `.editorconfig`, `.prettierrc`, `.lintstagedrc`, `skills-lock.json` | Housekeeping.                                                                                                                           |

## Package source layout convention (Verified)

Every package follows `src/<domain>/` with an `index.ts` per domain folder
(enforced by `folder-convention.test.ts`). Entry points are `src/index.ts`
(and declared subpaths). Build output is `dist/` via tsc.

## Observations

- The repository is a single Bun workspace with no other orchestration (`.moon/` is absent).
- `docs/` and `engineering/` both contain design material; this docset adds a third,
  independent layer under `docs/ground-up/`.
- The working tree is heavily modified relative to `HEAD` (172 M, 124 D, 102 ??),
  so repository history is not a reliable description of the current architecture.
