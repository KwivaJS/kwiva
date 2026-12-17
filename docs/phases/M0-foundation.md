# M0 — Foundation

**Goal:** Monorepo scaffold, toolchain, engine-seal gate, graph gate.

**Depends on:** nothing (starting point).
**Enables:** M1 (core).

---

## Skills to load

| Skill                            | When                             |
| -------------------------------- | -------------------------------- |
| `monorepo-management`            | Batch 0.1 — workspace structure  |
| `typescript-advanced-types`      | Batch 0.2 — tsconfig, type gates |
| `setup-pre-commit`               | Batch 0.3 — git hooks            |
| `verification-before-completion` | M0 gate — final verification     |

---

## Batch 0.1 — Workspace scaffold `[parallel]`

**Skills:** `monorepo-management`

**Description:** Initialize the monorepo structure with all 11 `@kwivajs/*`
package stubs. Each stub has a `package.json`, `tsconfig.json`, and empty
`src/index.ts`. Verify workspace linking works with `bun install`.

### Checklist

- [ ] Pre-done (verify, don't redo): root `package.json` (workspaces, moon
      scripts, changesets, bun>=1.4.0), root `tsconfig.json` (`strict`,
      `noUncheckedIndexedAccess`, `verbatimModuleSyntax`),
      `.changeset/config.json`, `.moon/`, `build.ts`, `scripts/`,
      `.gitignore` — all exist and match this spec
- [ ] Update root `package.json`:
  ```json
  {
    "name": "kwiva",
    "private": true,
    "workspaces": ["packages/*"],
    "scripts": {
      "build": "moon run :build",
      "test": "moon run :test",
      "typecheck": "moon run :typecheck",
      "lint": "moon run :lint"
    },
    "devDependencies": {
      "@changesets/cli": "^2.x",
      "typescript": "^5.x"
    }
  }
  ```
- [ ] Verify `tsconfig.json` has: `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`
- [ ] Create empty package stubs under `packages/` (the **publishing-shaped**
      stub format — the 9 existing stubs establish this as the standard, so new
      stubs match, not the older `main: src/index.ts` letter):
  - `packages/core/package.json` (name: `@kwivajs/core`)
  - `packages/config/package.json` (name: `@kwivajs/config`, ADR-0013)
  - `packages/data/package.json` (name: `@kwivajs/data`)
  - `packages/http/package.json` (name: `@kwivajs/http`)
  - `packages/auth/package.json` (name: `@kwivajs/auth`)
  - `packages/client/package.json` (name: `@kwivajs/client`)
  - `packages/ui/package.json` (name: `@kwivajs/ui`)
  - `packages/jobs/package.json` (name: `@kwivajs/jobs`)
  - `packages/events/package.json` (name: `@kwivajs/events`)
  - `packages/mail/package.json` (name: `@kwivajs/mail`)
  - `packages/cli/package.json` (name: `@kwivajs/cli`)
- [ ] Each stub has: `name`, `version: "0.0.0"`, `type: "module"`,
      `main: "./dist/index.js"`, `types: "./dist/index.d.ts"`, `exports`
      with a `bun` condition pointing at `./src/index.ts`, `files: ["dist"]`,
      `publishConfig: { access: "public" }`, `engines.bun >= 1.4.0`, and
      `build`/`test`/`typecheck`/`lint` scripts (bun run ../../build.ts,
      bun test, tsc --noEmit, oxlint src)
- [ ] Each stub has a `tsconfig.json` extending root
- [ ] Each stub has `src/index.ts` exporting nothing (`export {}`)
- [ ] `@kwivajs/config` depends on `@kwivajs/core`; `@kwivajs/client` depends on
      `@kwivajs/core`, `@kwivajs/http`, `@kwivajs/auth`; `@kwivajs/ui` depends on
      `@kwivajs/core`, `@kwivajs/http`, `@kwivajs/auth`, `@kwivajs/client` — per
      `06-package-map.md`
- [ ] Run `bun install` — workspace links resolve

### Documentation

- `docs/framework/06-package-map.md` — package inventory
- `docs/framework/03-architecture-overview.md` — architecture overview
- `AGENTS.md` — hard rules, tooling

### Commit

```
feat(scaffold): initialize monorepo with 11 package stubs
```

---

## Batch 0.2 — Engine-seal gate `[parallel]`

**Skills:** `typescript-advanced-types`

**Description:** Create the engine-seal boundary test that enforces
ADR-0009: each engine is imported only inside its owning `@kwivajs/*` package.

### Checklist

- [ ] Create `test/functionality/engine-imports.test.ts`
- [ ] The test scans `packages/*/src/**/*.ts` and asserts:
  - No `import ... from 'bun'` outside `@kwivajs/data` (only `SQL`, the
    production dialect)
  - No `import ... from 'elysia'` outside `@kwivajs/http`
  - No `import ... from '@elysia/eden'` or `'@tanstack/*'` outside
    `@kwivajs/client`
  - No `import ... from 'kysely'` or `'@electric-sql/pglite'` outside
    `@kwivajs/data`
  - No `import ... from 'evlog'` outside `@kwivajs/core`
  - No `import ... from 'react'` outside `@kwivajs/ui` and `@kwivajs/client`
- [ ] Test passes on empty stubs (no imports yet)
- [ ] Test reads from a config map so new engines are added declaratively

### Documentation

- `docs/framework/adr/ADR-0009-definex-surface-covenant.md` — sealed engines rule
- `AGENTS.md` — "App code imports only @kwivajs/*"

### Commit

```
test(gate): add engine-seal boundary test
```

---

## Batch 0.3 — Graph gate + pre-commit + CI script `[parallel]`

**Skills:** `setup-pre-commit`

**Description:** Create the package dependency graph gate, configure git
hooks, and wire up the CI validation script.

### Checklist

- [ ] Create `test/functionality/graph.test.ts`
- [ ] The test reads all `package.json` files and asserts:
  - `@kwivajs/core` has zero `@kwivajs/*` dependencies
  - No package depends on `@kwivajs/cli`
  - No cycles in the `@kwivajs/*` dependency graph
- [ ] Configure Husky + lint-staged (Prettier on commit)
- [ ] Update `scripts/ci-validate.ts` to run: typecheck, test, engine-seal, graph gate

### Documentation

- `docs/framework/06-package-map.md` — graph invariants
- `docs/framework/adr/ADR-0009-definex-surface-covenant.md` — acyclic graph

### Commit

```
test(gate): add package graph cycle detection
```

---

## M0 gate

```bash
bun install
bun run typecheck
bun test test/functionality/ --path-ignore-patterns="archive"
scripts/ci-validate.ts
```

All must pass. No changeset needed for M0 (scaffold only).

### What DONE looks like

- `packages/` contains 11 stubs, each with `package.json`, `tsconfig.json`, `src/index.ts`
- `bun install` succeeds with workspace links
- `test/functionality/engine-imports.test.ts` passes (no violations)
- `test/functionality/graph.test.ts` passes (no cycles)
- `scripts/ci-validate.ts` runs end-to-end
- Pre-commit hooks configured (Prettier)
