---
title: ADR-0134 — CLI terminal rendering engines
status: Accepted
date: 2026-12-01
scope: @kwivajs/cli
---

# ADR-0134 — CLI terminal rendering engines

## Context

Artisan's command output is a first-class surface: `Illuminate\Console\Concerns\InteractsWithIO`
provides `line/info/comment/question/warn/alert/error`, `table`, and progress
bars; `Illuminate\Console\View\Components\*` adds styled `task`, `bulletList`,
and `twoColumnDetail` rows; `laravel/prompts` supplies `ask`, `secret`,
`confirm`, `choice`, and `anticipate`. Kwiva 0.3 has none of this — its CLI
writes raw strings with `console.log`.

`@kwivajs/cli` already declares `@clack/prompts` and `leven` as declared dependencies; the graph gate's
`KNOWN_UNUSED` ratchet tolerated them until they became consumed. Rendering tables and color by hand is possible but
would duplicate mature, well-tested behavior.

## Decision

### D1 — Two new engines, sealed to `@kwivajs/cli`

- `yoctocolors` for ANSI styling. It already implements TTY detection and
  `NO_COLOR`/`FORCE_COLOR`; the CLI never writes raw escape sequences.
- `cli-table3` for aligned tables (used by `route:list`, `about`, `event:list`,
  `schedule:list`, `migrate:status`).

`ENGINE_OWNERS` gains both entries with owner `packages/cli`. No other package
may import them; the engine-imports gate enforces it.

### D2 — Prompts and spinners stay on the existing engine

`@clack/prompts` backs `ask`/`confirm`/`select`/`secret` and the spinner.
`leven` backs command suggestions and typo correction. As these become used, their
entries are removed from `KNOWN_UNUSED` (that set may only shrink).

### D3 — Styled components are framework code, not an engine

`task`, `twoColumnDetail`, `note`, and the framed error renderer are small
functions in `packages/cli/src/io/` built on the two engines above. They are
not a new package: one concern, one package (ADR-0009).

### D4 — Output modes are decided once

`createOutput(flags)` returns an `output` object with `info/success/warn/error/
note/line/table/task/twoColumnDetail/progress`. Behavior is selected centrally:

- `NO_COLOR` or `--no-ansi` → plain text;
- `--quiet` → only errors on stderr;
- `--json` → a single JSON envelope on stdout, no ANSI, no progress;
- otherwise → styled output when stdout is a TTY.

Commands never branch on these flags themselves. `mcp` keeps stdout reserved
for the stdio protocol and logs diagnostics to stderr.

## Consequences

- `packages/cli/package.json` gains two runtime dependencies; the lockfile is
  refreshed and a `minor` changeset records them.
- Engine-seal and graph gates pass after updating `ENGINE_OWNERS`/`KNOWN_UNUSED`.
- Output snapshots are testable by injecting flags rather than mocking TTY.

**Related**: ADR-0009, ADR-0011, ADR-0133.
