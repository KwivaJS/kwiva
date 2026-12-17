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

## What it owns

- `kwiva new <name>` (alias `create`) — a runnable app with pinned
  dependencies, strict `tsconfig.json`, `src/bootstrap/app.ts`,
  `bootstrap/server.ts`, a welcome controller, a first passing test, README,
  `.gitignore` and `.env.example`.
- `kwiva make:*` generators for all registered kinds (`config`, `service`,
  `model`, `controller`, `middleware`, `contract`, `policy`, `gate`, `job`,
  `task`, `workflow`, `event`, `listener`, `mail`, `factory`, `migration`,
  `seeder`, `page`, `mcp-tool`, `command`) plus composite `make:crud`.
- Toolchain: `dev`, `build`, `test`, `task`, `route:list`.
- Database: `migrate`, `migrate:generate`, `migrate:status`,
  `migrate:rollback`, `db:migrate`, `db:status`, `db:rollback`, `db:seed`.
- Operations: `queue:work`, `queue:failed`, `queue:retry`, `queue:clear`,
  `schedule:list`, `schedule:run`, `schedule:work`, `workflows:work`,
  `storage:sync`, `storage:clear`, `search:reindex`, `mcp`, `mcp:print-config`.
- Diagnostics: `list`, `help`, `about`, `version`, `env`, `config:show`,
  `config:cache`, `config:clear`, `event:list`, `doctor`.
- The shared config-section seam (`applyConfigSections`, `loadAppConfig`),
  the dev server (`bootDevServer`, `startApp`) and the build pipeline.
- App command discovery: `src/app/commands/` is scanned by `defineApp`.

## Usage

### Scaffold

```bash
bun x kwiva new my-app
cd my-app
bun install
bun run dev      # http://localhost:3000
bun run test     # in-process HTTP tests, no port required
```

### Daily commands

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

### App commands

**Const names are the command identity.** Commands live in
`src/app/commands/` and are discovered by `defineApp`:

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

### Global flags

`--env=`, `--json`, `--quiet`, `--verbose`, `--no-ansi`, `--no-interaction`,
`--version`, `-V`, `-h`/`--help`. `--json` emits a machine-readable envelope
and suppresses prose; `--quiet` suppresses non-error output.

### Output

`ctx.io` provides `line`, `info`, `success`, `warn`, `error`, `note`, `json`,
`table`, `task`, `twoColumnDetail` and `progress`. `ctx.input` provides `ask`,
`confirm`, `select` and `secret`. Prompts and spinners are suppressed in
JSON, quiet and non-interactive modes.

### Generators

`kwiva make:<kind> {name?} [--force] [--dry-run] [--check] [--test]`.
Generated files land in the default folder with the right `defineX` shape and
suffix; `--test` also writes a real test that imports the new unit. Nested
names (`Admin/User`) and external stubs under `stubs/<kind>.stub` are
supported; `stub:publish` copies stubs into the app.

## Configuration

The CLI reads `src/config/*.ts` and `.env`. Global flags override env, and
`--env=` selects the environment. `config:cache` / `config:clear` manage the
prebuilt config; `env` and `config:show` inspect resolved values.

## Main exports

`run`, `resolveCommand`, `allCommands`, `visibleCommands`, `callCommand`,
`parseGlobalFlags`, `defineCommand`, `dispatchAppCommand`, `loadAppCommands`,
`parseCommandArgs`, `parseSignature`, `formatCommandHelp`,
`formatCommandList`, `applyConfigSections`, `loadAppConfig`, `startApp`,
`bootDevServer`, `buildCommand`, `devCommand`, `testCommand`, `doctorCommand`,
`mcpCommand`, `storageSyncCommand`, `storageClearCommand`,
`searchReindexCommand` (all built-ins are also reachable through
`allCommands`), the generator surface (`planConstruct`, `writeConstruct`,
`runMake`, `publishStubs`, `listStubs`, `MAKE_KINDS`, `MAKE_TARGETS`),
route-tree codegen (`collectRoutes`, `collectPages`, `emitRouteTree`,
`writeRouteTree`), `renderBanner`, `renderError`, `introspect`, and the
`CLI_VERSION` constant with the command lifecycle events.

## Documentation

- <https://kwiva.js.org>
- [CLI reference](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/cli-reference.md)
- [Project structure](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/project-structure.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivacli--commands-generators-toolchain)
