---
"@kwiva/cli": minor
"@kwiva/core": minor
---

R4 CLI application shell and command contract (ADR-0133–0135).

- BREAKING: `defineCommand` is a single `{ signature, handle(ctx) }` contract;
  the old `name`/`options`/`handler` record is removed.
- Removed `optionKind`, `CommandOption`, `CommandOptionKind`,
  `CommandOptionValue`, and `CommandOptions`. Parsed option values are exposed as
  `ParsedOptionValue` / `ParsedOptions`.
- Artisan-style signatures support `{arg}`, `{arg?}`, `{arg=default}`,
  `{arg*}`, `{arg?*}`, `{--flag}`, `{--opt=}`, `{--opt=default}`, shortcuts,
  arrays, and `: description`. Canonical verbs use `migrate`, `migrate:status`,
  `migrate:rollback`, `db:seed`, `new`, etc.; legacy names are aliases.
- Central `run(argv)`, registry, namespace grouping, `list`, `help <cmd>`,
  `about`, global flags, lifecycle events, `callCommand(..., { buffer })`,
  `ctx.call`/`ctx.callSilently`, and `ctx.trap` cleanup.
- First-class make commands (`make:model`, `make:crud`, ...), external stubs
  (`stub:publish`, `stub:list`), `--force`, `--dry-run`, `--check`, `--test`,
  nested names, and companion flags.
- Terminal I/O layer sealed to `@kwiva/cli`: `yoctocolors`, `cli-table3`, and
  `@clack/prompts`; `@clack/core` removed; `--json`, `--quiet`, `--no-ansi`,
  TTY/`NO_COLOR`, framed errors, tables, `task`, `twoColumnDetail`, progress.
- New built-ins: `about`, `env`, `config:show`, `config:cache`, `config:clear`,
  `event:list`, `schedule:*`, `queue:*`, `stub:*`, `route:list` filters,
  `doctor --json`, `key:generate --force`.
- `writeConstruct` is async; no `Bun.spawnSync` in generators.
- `queueCommand` is deferred; see ADR-0135.
