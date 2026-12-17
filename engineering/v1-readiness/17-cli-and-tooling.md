# 17 — CLI, project structure and adoption experience

**Spec baseline:** [`docs/framework/cli-reference.md`](../../docs/framework/cli-reference.md),
[`ADR-0133`](../../docs/framework/adr/ADR-0133-cli-application-shell.md),
[`ADR-0134`](../../docs/framework/adr/ADR-0134-cli-terminal-rendering.md),
[`ADR-0135`](../../docs/framework/adr/ADR-0135-command-bus-and-events.md)

## The CLI is real

`@kwivajs/cli@0.3.0` has ~6,100 non-test source lines and ~30 test files. Its
bin (`packages/cli/bin/kwiva:1-4`) calls `main()`; the command registry
(`application/registry.ts:12-21`) composes builtins, ops, help, `make:*` and app
commands from `src/app/commands/`. Resolution is exact → alias → Levenshtein
suggestion (`application/resolve.ts:15-30`).

Command inventory (from `commands/builtins.ts`, `ops.ts`, `help.ts`, `make/commands.ts`):
`dev`, `build`, `test`, `new`/`create`, `migrate*`, `db:seed`, `task`,
`route:list`, `key:generate`, `storage:sync/clear`, `search:reindex`, `mcp`,
`mcp:print-config`, `doctor`, `about`, `env`, `config:show/cache/clear`,
`event:list`, `schedule:list/run/work`, `queue:work/failed/retry/clear`,
`db:migrate/status/rollback`, `stub:publish/list`, `list`, `help`, `version`,
19 `make:*` kinds plus `make:crud`.

`kwiva dev` is a genuine supervisor: polls `src/` every 250 ms with `Bun.Glob`+
stat, debounces 150 ms, rebuilds client + SSE generation, respawns only for
server-file changes, and registers SIGINT/SIGTERM (`commands/dev.ts:30-179`).
It exists because Bun 1.4 has no `watch` global (`:52-56`). `kwiva build` uses
`Bun.build` with splitting, a workspace resolver and CSS entry point.

## Release blockers

### R-02 — published binary is broken (P0)

`cli/package.json:15-18` publishes only `["dist","bin"]`, but `bin/kwiva:2`
imports `../src/commands/index.ts` and the `bun` export targets `./src/index.ts`.
An npm-installed CLI has no `src/` and fails immediately. In-repo tests pass
because `src/` exists locally (`binary.test.ts:6-21` spawns the in-repo bin).

**Fix:** either publish `src` as well, or (preferred) make `bin/kwiva` import
`../dist/index.js` and ensure the built JS is executable under Bun. Add a test
that packs the tarball, installs it into a temp directory and runs
`kwiva --version`.

### R-10 — adoption flow is not runnable (P1)

`kwiva new` (`commands/app.ts:284-330`) writes a `package.json` with only
`dev/build/test` scripts, `bootstrap/app.ts`, six config files,
`migrations/index.ts` and empty folders. It writes **no dependencies, no
`bootstrap/server.ts`, no `tsconfig.json`, no README**. The generated app
cannot start without manual edits.

Additional drift:

- `docs/framework/cli-reference.md:75` documents global `-h`; `application/flags.ts:104-124` only handles `--help`/`-V` before the command word.
- `docs/r1-r2-r3.md:478` says 18 generators; `make/registry.ts:4-23` has 19 + `make:crud`.
- Generated test stub is `expect(true).toBe(true)` (`make/run.ts:92-96`).
- `queue:work` returns after a 25 ms sleep while the worker keeps the process alive (`ops.ts:53-69`) — works, but surprising.
- `packages/cli/moon.yml` is stale after `.moon/` removal.
- Deferred by design: `serve`, `install`, `upgrade`, `tinker`, `migrate:fresh/refresh`, `db:wipe`, `queue:restart` (`docs/r1-r2-r3.md:797`).

## Recommended v1 CLI scope

Keep the current command set. Do **not** expand to a large CLI before framework
conventions are stable (the spec's own warning). Required before v1:

1. Fix packaging (R-02).
2. Make `kwiva new` produce a runnable app with pinned deps, server entrypoint,
   tsconfig, and a first test that passes (R-10).
3. Align docs with commands; implement global `-h` or remove the claim.
4. Replace tautological generated tests with a smoke assertion against the
   generated construct.
5. Add tarball-install test to CI.

## Toolchain relationship

Repo-level `scripts/workspace.ts`/`scripts/ci-validate.ts` and app-level
`kwiva dev/build/test` are separate and do not call each other. That is fine,
but the labels "moon :typecheck" in `ci-validate.ts:7-15` are stale and CI omits
lint + examples (R-05).

Cross-references: [06-developer-experience.md](06-developer-experience.md),
[18-testing-strategy.md](18-testing-strategy.md).
