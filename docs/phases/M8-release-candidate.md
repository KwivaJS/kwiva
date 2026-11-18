# M8 — Release Candidate

**Goal:** CLI, example app, documentation, smoke tests, release preparation.

**Depends on:** M0–M7 (everything).
**Enables:** v0.1.0 release.

---

## Skills to load

| Skill                            | When                               |
| -------------------------------- | ---------------------------------- |
| `clean-architecture`             | All batches — CLI is final package |
| `bash-defensive-patterns`        | Batch 8.1 — CLI shell commands     |
| `changelog-automation`           | Batch 8.4 — changelog generation   |
| `git-workflow-and-versioning`    | Batch 8.4 — versioning             |
| `shipping-and-launch`            | Batch 8.4 — release prep           |
| `verification-before-completion` | M8 gate — final verification       |

---

## Batch 8.1 — CLI (kwiva binary)

**Skills:** `bash-defensive-patterns`

**Description:** Implement the `kwiva` CLI with all commands: `create`,
`make:*`, `dev`, `build`, `test`, `migrate`, `seed`, `task`, `route:list`,
`key:generate`.

### Checklist

- [ ] Create `packages/cli/src/index.ts` — CLI entry point
- [ ] Commands:
  - `kwiva create <name>` — scaffold new app
  - `kwiva make:model <name>` — generate model (ADR-0009)
  - `kwiva make:controller <name>` — generate controller
  - `kwiva make:middleware <name>` — generate middleware
  - `kwiva make:service <name>` — generate service
  - `kwiva make:page <name>` — generate page
  - `kwiva make:job <name>` — generate job
  - `kwiva make:event <name>` — generate event
  - `kwiva make:task <name>` — generate task
  - `kwiva make:mail <name>` — generate mail
  - `kwiva make:command <name>` — generate command
  - `kwiva dev` — start dev server with HMR
  - `kwiva build` — production build
  - `kwiva test` — run tests
  - `kwiva migrate` — apply migrations
  - `kwiva migrate:generate` — generate migration from drift
  - `kwiva migrate:status` — show migration status
  - `kwiva migrate:down` — rollback last batch
  - `kwiva seed` — run seeders
  - `kwiva task <name>` — run a task
  - `kwiva route:list` — list all routes
  - `kwiva key:generate` — generate APP_KEY
- [ ] `make:*` generators produce files matching the spec templates (convention-based naming: const name IS the identity)
- [ ] Help text for every command
- [ ] Export `kwiva` binary in `packages/cli/package.json` bin

### Documentation

- `docs/framework/07-feature-catalog.md#definition-of-done` — make:* requirement
- `docs/framework/06-package-map.md` — @kwiva/cli surface

### Commit

```
feat(cli): implement kwiva CLI with all commands and generators
```

---

## Batch 8.2 — Example app `[parallel with 8.1]`

**Skills:** `clean-architecture`

**Description:** Build a working example app that exercises all constructs:
model (with fluent query builder), controller, service, page, job, event,
policy, command. All use convention-based naming (const name IS the identity)
with proper suffixes.

### Checklist

- [ ] Create `examples/todo-app/` with:
  - `src/config/` — configuration sections (`app.ts`, `database.ts`, `auth.ts`,
    each a `defineConfig` call)
  - `src/app/models/todo.ts` — `const Todo = defineModel((f) => ({ ... }))`
  - `src/app/http/controllers/todos.ts` — `const TodosController = defineController({ ... })`
  - `src/app/services/todos.ts` — `const TodosService = defineService(({ context }) => ({ ... }))`
  - `src/app/http/middleware/auth.ts` — `const AuthMiddleware = defineMiddleware((ctx, next) => { ... })`
  - `src/ui/pages/todos/index.tsx` — `definePage({ ... })` (route derived)
  - `src/database/migrations/` — migration files
  - `src/database/seeders/` — seed data
- [ ] App passes: typecheck, test, build
- [ ] `kwiva dev` starts the example app
- [ ] `kwiva route:list` shows all routes

### Documentation

- `docs/framework/08-use-cases.md` — use cases
- `docs/framework/project-structure.md` — directory layout

### Commit

```
feat(examples): add todo-app example exercising all constructs
```

---

## Batch 8.3 — Documentation + test suite `[parallel with 8.1]`

**Skills:** `changelog-automation`

**Description:** Finalize all documentation and ensure comprehensive test
coverage.

### Checklist

- [ ] Update all `docs/framework/*.md` files to reflect implemented constructs
- [ ] Add JSDoc/TSDoc to all public APIs
- [ ] Create `docs/framework/adr/` entries for any new decisions
- [ ] Test coverage:
  - `@kwiva/core`: unit tests for defineApp, defineConfig, context, logger, errors
  - `@kwiva/data`: integration tests for model, query builder, migration
  - `@kwiva/http`: integration tests for pipeline, routes, WS, OpenAPI
  - `@kwiva/ui`: SSR tests, hook tests (mocked fetch)
  - `@kwiva/auth`: integration tests for sessions, policies
  - `@kwiva/jobs`: unit tests for defineJob, defineTask
  - `@kwiva/events`: unit tests for defineEvent
  - `@kwiva/mail`: unit tests for defineMail
  - `@kwiva/testing`: boot seam, withApp lifecycle, in-process client, factory integration
- [ ] All `docs/framework/07-feature-catalog.md` constructs have tests

### Documentation

- `docs/framework/07-feature-catalog.md#definition-of-done` — test requirement
- `AGENTS.md` — hard rules

### Commit

```
docs: finalize framework documentation and test coverage
```

---

## Batch 8.4 — Release prep + changesets

**Skills:** `git-workflow-and-versioning`, `shipping-and-launch`

**Description:** Prepare for v0.1.0 release: changesets, changelog, version
bumps, npm publish dry-run.

### Checklist

- [ ] Create changesets for all packages (if not already done per phase)
- [ ] Generate changelog from changesets
- [ ] Verify all packages type-check and pass tests
- [ ] Verify engine-seal gate passes
- [ ] Verify graph gate passes
- [ ] Run `scripts/ci-validate.ts` end-to-end
- [ ] npm publish dry-run for each package
- [ ] Tag release: `v0.1.0`
- [ ] Update README.md with installation and quick-start instructions

### Documentation

- `AGENTS.md` — contribution conventions
- `docs/framework/README.md` — docset reading order

### Commit

```
chore: prepare v0.1.0 release
```

---

## M8 gate (final)

```bash
# Full CI validation
scripts/ci-validate.ts

# Per-package verification
for pkg in core data http auth ui jobs events mail cli; do
  cd packages/$pkg
  bun run typecheck
  bun test
  cd ../..
done

# Gate tests
bun test test/functionality/

# Example app
cd examples/todo-app
bun run typecheck
bun run build
cd ../..
```

Create changeset: all packages — minor bump — "v0.1.0 release."

### What DONE looks like

- `packages/cli/src/index.ts` exports all CLI commands
- `packages/cli/package.json` has `bin.kwiva`
- `examples/todo-app/` passes typecheck, test, build
- All docs reflect implemented constructs (convention-based naming throughout)
- All public APIs have JSDoc/TSDoc
- Test coverage for all constructs
- All changesets created
- Changelog generated
- `scripts/ci-validate.ts` passes end-to-end
- Engine-seal and graph gates pass
- npm publish dry-run succeeds
- Release tagged `v0.1.0`
