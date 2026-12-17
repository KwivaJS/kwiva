# @kwivajs/cli

The `kwiva` command-line interface: scaffolding, generators, the dev server,
builds, tests, migrations, queues, schedules, MCP and durable workflows.

Every command is built on the same command contract (`defineCommand`), so app
commands look and behave like framework commands.

## Install

```bash
bun add -d @kwivajs/cli
```

The package installs the `kwiva` binary.

## Quick start

```bash
bun x kwiva new my-app
cd my-app
bun install
bun run dev      # http://localhost:3000
bun run test     # in-process HTTP tests, no port required
```

`kwiva new` writes a runnable app: pinned dependencies, a strict
`tsconfig.json`, `src/bootstrap/app.ts`, typed config sections, a welcome
controller, a root layout, an empty migration index, a first passing test,
`README.md`, `.gitignore` and `.env.example`.

## Daily commands

```bash
kwiva dev
kwiva build
kwiva test
kwiva make:model Post -m -f -s -c -p
kwiva make:crud Post
kwiva migrate
kwiva db:seed
kwiva route:list --json
kwiva queue:work --queue=mail --concurrency=4
kwiva schedule:work
kwiva workflows:work --concurrency=4
kwiva doctor --json
```

Run `kwiva list` for everything, or `kwiva help <command>` for one command.

## App commands

Const names are the command identity. Commands live in `src/app/commands/` and
are discovered by `defineApp`:

```ts
import { defineCommand } from "@kwivajs/core";

export const SendInvoiceCommand = defineCommand({
  signature: "billing:send {user} {invoice?} {--Q|queue=default}",
  description: "Send an invoice",
  handle: async (ctx) => {
    // ctx.args.user, ctx.args.invoice, ctx.options.queue
    // ctx.io.line / info / success / warn / error / table / task
    // ctx.input.ask / confirm / select / secret
    // ctx.call / ctx.callSilently
  },
});
```

Signature tokens cover positionals (`{arg}`, `{arg?}`, `{arg=default}`,
`{arg*}`, `{arg?*}`), flags (`{--flag}`), options (`{--opt=}`,
`{--opt=default}`, `{--opt=*}`) and shortcuts (`{--x|opt=}`). Help text is
generated from the signature.

## What you get

- **Scaffolding**: `kwiva new <name>` (alias `create`).
- **Generators**: `kwiva make:*` for config, service, model, controller,
  middleware, contract, policy, gate, job, task, workflow, event, listener,
  mail, factory, migration, seeder, page, mcp-tool and command, plus composite
  `make:crud`.
- **Toolchain**: `dev`, `build`, `test`, `task`, `route:list`.
- **Database**: `migrate`, `migrate:generate`, `migrate:status`,
  `migrate:rollback`, `db:migrate`, `db:status`, `db:rollback`, `db:seed`.
- **Operations**: `queue:work`, `queue:failed`, `queue:retry`, `queue:clear`,
  `schedule:list`, `schedule:run`, `schedule:work`, `workflows:work`,
  `storage:sync`, `storage:clear`, `search:reindex`, `mcp`, `mcp:print-config`.
- **Diagnostics**: `list`, `help`, `about`, `version`, `env`, `config:show`,
  `config:cache`, `config:clear`, `event:list`, `doctor`.

## Global flags

`--env=`, `--json`, `--quiet`, `--verbose`, `--no-ansi`, `--no-interaction`,
`--version`, `-V`, `-h`/`--help`. `--json` emits a machine-readable envelope
and suppresses prose; `--quiet` suppresses non-error output.

## Output

`ctx.io` provides `line`, `info`, `success`, `warn`, `error`, `note`, `json`,
`table`, `task`, `twoColumnDetail` and `progress`. `ctx.input` provides `ask`,
`confirm`, `select` and `secret`. Prompts and spinners are suppressed in JSON,
quiet and non-interactive modes.

## Generators

`kwiva make:<kind> {name?} [--force] [--dry-run] [--check] [--test]`.
Generated files land in the default folder with the right `defineX` shape and
suffix; `--test` also writes a real test that imports the new unit. Nested names
(`Admin/User`) and external stubs under `stubs/<kind>.stub` are supported;
`stub:publish` copies stubs into the app.

## Configuration

The CLI reads `src/config/*.ts` and `.env`. Global flags override env, and
`--env=` selects the environment. `config:cache` / `config:clear` manage the
prebuilt config; `env` and `config:show` inspect resolved values.

## How it fits

`@kwivajs/cli` is the operator-facing package: it composes the framework
(`core`, `http`, `data`, `auth`, `client`, `events`, `jobs`, `mail`, `mcp`,
`storage`, `ui`, `workflows`, `testing`, `panel`) to scaffold, run and inspect
apps. Applications rarely import it directly; they run the `kwiva` binary.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [CLI reference](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/cli-reference.md)
- [Project structure](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/project-structure.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivacli--commands-generators-toolchain)
