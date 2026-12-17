---
title: ADR-0133 — CLI application shell and signature contract
status: Accepted
date: 2026-12-01
scope: @kwivajs/core, @kwivajs/cli
---

# ADR-0133 — CLI application shell and signature contract

## Context

`@kwivajs/cli` 0.3.0 has the command breadth of a mature framework CLI but not
its console framework. `src/commands/index.ts` is an argv `if/else` chain;
each built-in re-parses its own flags. `defineCommand` understands only a
`Record<string, CommandOption>` of `--flags` and `--options`: no positional
arguments, signature strings, shortcuts, aliases, arrays, or generated
argument help. Output is ad-hoc `console.log`/`console.error` with a static
help string.

Laravel Artisan (12.x/13.x docs and `laravel/framework` source) models this
differently. `Illuminate\Console\Parser::parse()` compiles one signature —
`mail:send {user} {--Q|queue=default} {--id=*}` — into typed arguments and
options; `Illuminate\Console\Command` composes concerns for I/O, calling other
commands, signals, and prompting for missing input; `Illuminate\Console\Application`
adds global input definitions, aliases, lazy resolution, and a buffered
`call()`. Kwiva should follow that command-authoring model without importing
Symfony Console (a PHP engine).

## Decision

### D1 — One signature string is the command contract

`defineCommand` (still a `defineX` factory, ADR-0009) accepts a single options
object whose identity is `signature`:

```ts
defineCommand({
  signature: "mail:send {user} {--Q|queue=default} {--id=*}",
  description: "Send a marketing email",
  aliases: ["mail:send-email"],
  handle: async (ctx) => {
    const user = ctx.args.user;
    const queue = ctx.options.queue;
  },
});
```

Token grammar (Artisan parity): `{arg}`, `{arg?}`, `{arg=default}`, `{arg*}`,
`{arg?*}`, `{--flag}`, `{--opt=}`, `{--opt=default}`, `{--x|opt=default}`,
with `: description` on either side. The command name is the first token.

This **replaces** the 0.3 `name`/`options`/`handler` contract. It is an approved
breaking change: the barrel snapshot is updated deliberately and a `minor`
changeset records the 0.x break. `optionKind`, `CommandOption`,
`CommandOptionKind`, `CommandOptionValue`, and `CommandOptions` are removed;
`CommandDefinition`, `CommandContext`, and the parsed-argument types remain.
Parsed option values are exposed as `ParsedOptionValue` / `ParsedOptions`.

### D2 — The handler receives a context, not a bare options bag

`handle(ctx)` gets `args`, `options`, `io`, `input`, `call`, `callSilently`, and
`trap`. The `io` and `input` members are structural interfaces declared in
`@kwivajs/core` (types only — core keeps zero `@kwivajs/*` dependencies, ADR-0009)
and implemented by `@kwivajs/cli`. No app-facing construct imports a rendering
engine.

### D3 — A declarative application shell replaces the argv switch

`packages/cli/src/application/` owns: a command registry (built-ins plus
discovered `src/app/commands/` units, grouped by namespace), resolution
(exact name → alias → `leven` did-you-mean), a central `run(argv)` that parses
global flags (`--env`, `--json`, `--quiet`, `--verbose`, `--no-ansi`,
`--no-interaction`, `--version`), `list`, `help <command>`, and lifecycle
events. Every built-in command is described by the same `CommandDefinition`
shape as an app command; `main()` delegates to `run()`.

Legacy command names (`create`, `migrate:down`, …) are retained as **aliases**
so no capability disappears in the breaking release. Canonical verbs follow
Artisan (`migrate`, `migrate:status`, `db:seed`, `new`).

### D4 — Global output rules

Color is emitted only in a TTY, honors `NO_COLOR`/`--no-ansi`, and `--json`
switches every command to a machine-readable envelope. `--quiet` suppresses
non-error output. All framework console output goes through the IO layer
(ADR-0134); no ad-hoc `console.log` in runtime code.

## Consequences

- Existing `defineCommand` apps need a mechanical migration: `{ name, options,
handler }` → `{ signature, handle }`. The changeset documents it.
- The barrel-surface snapshot changes (removals plus additions); the graph
  stays acyclic and `core` gains no dependency.
- Argument/help parsing is pure and unit-testable in `@kwivajs/cli`.

**Related**: ADR-0009, ADR-0011 (CLI-first DX), ADR-0013, ADR-0134, ADR-0135.
