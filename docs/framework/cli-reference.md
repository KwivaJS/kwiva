# CLI reference

The `kwiva` binary ships in `@kwiva/cli`. Application commands live in
`src/app/commands/` and are discovered by `defineApp` (ADR-0013). The command
contract is `defineCommand({ signature, handle(ctx) })` (ADR-0133); rendering
and I/O are centralized in `@kwiva/cli` (ADR-0134); programmatic dispatch and
lifecycle events are exposed by the command bus (ADR-0135).

## Kwiva Framework identity, version, and banner

The product is **Kwiva Framework**; `kwiva` is the executable, and
`@kwiva/cli` is the npm package. `@kwiva/cli/package.json` is the source of
truth for `CLI_VERSION` (currently `0.3.0`); do not maintain a second hardcoded
version. `@kwiva/core` has its own independent package version.

```sh
kwiva --version
kwiva version
kwiva -V
kwiva version --json
kwiva version --quiet
```

Human output is `Kwiva Framework v<version>`. JSON output contains `name`,
`version`, `package`, `cli`, and `cliVersion`, with no ANSI styling. An explicit
version request is printed even in quiet mode and does not print a banner.

Bare `kwiva`, `kwiva --help`, `kwiva list`, and `kwiva help` use a compact
**Kwiva Framework** header showing version, runtime/tagline, and usage. Ordinary
commands, per-command help, version output, MCP protocol output, JSON output,
quiet output, buffered/nested `callCommand`, and `ctx.call*` do not add a
banner. `list --json` retains its machine-readable shape. `kwiva about` shows
framework version, CLI package version, application, environment, Bun runtime,
platform, root, and config sections; `kwiva about --json` emits the same data
without prose.

## Command authoring

```ts
import { defineCommand } from "@kwiva/core";

export const SendInvoiceCommand = defineCommand({
  signature:
    "billing:send {user} {invoice?} {--Q|queue=default} {--id=*} {--force}",
  description: "Send an invoice",
  aliases: ["send-invoice"],
  handle: async (ctx) => {
    // ctx.args.user, ctx.args.invoice
    // ctx.options.queue, ctx.options.id, ctx.options.force
    // ctx.io, ctx.input, ctx.call, ctx.callSilently, ctx.trap
  },
});
```

### Signature grammar

| Token             | Meaning                   |
| ----------------- | ------------------------- |
| `{arg}`           | required positional       |
| `{arg?}`          | optional positional       |
| `{arg=default}`   | positional with default   |
| `{arg*}`          | array positional          |
| `{arg?*}`         | optional array positional |
| `{--flag}`        | boolean flag              |
| `{--opt=}`        | string option             |
| `{--opt=default}` | option with default       |
| `{--opt=*}`       | repeatable array option   |
| `{--x             | opt=}`                    | shortcut + long name |
| `: description`   | token help text           |

The command name is the first signature token.

## Global flags

`--env=`, `--json`, `--quiet`, `--verbose`, `--no-ansi`, `--no-interaction`,
`--version`, `-V`, `-h`/`--help`. `-h` is a global flag before the command word;
after a command, `-h`/`--help` is parsed by that command's signature.
`--json` emits a machine-readable envelope and
suppresses prose; `--quiet` suppresses non-error output; `--no-ansi` disables
ANSI; color honors `NO_COLOR`/`FORCE_COLOR`, `TERM=dumb`, and TTY. `NO_COLOR`
and `--no-ansi` win over forced color. Non-TTY, JSON, quiet, and buffered output
remain safe. Command discovery is namespace-grouped; `formatCommandList` and
`formatCommandHelp` retain plain-text defaults and accept optional CLI style
only when supplied. `@kwiva/cli` exposes `renderBanner` for pure banner
rendering.

## Output

`ctx.io` provides `line`, `info`, `success`, `warn`, `error`, `note`, `json`,
`table`, `task`, `twoColumnDetail`, `progress`. `ctx.input` provides `ask`,
`confirm`, `select`, `secret`. Spinner/progress and prompting are suppressed in
non-interactive/JSON/quiet modes. Framework output never writes ad-hoc
`console.log`; `@kwiva/cli` owns `@clack/prompts`, `yoctocolors`, and
`cli-table3`. `mcp` keeps stdout for the protocol and sends diagnostics to
stderr.

## Canonical commands

| Area           | Commands                                                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discovery      | `list`, `help <cmd>`, `about [--json]`, `version`, `--version`, `-V`, `-h`/`--help`                                                                |
| Scaffolding    | `new` (`create`), `kwiva make:*`, `make:crud`, `key:generate`                                                                                      |
| Stubs          | `stub:publish`, `stub:list`, `--force`, `--dry-run`, `--check`, `--test`                                                                           |
| Database       | `migrate`, `migrate:generate`, `migrate:status`, `migrate:rollback` (`migrate:down`), `db:migrate`, `db:status`, `db:rollback`, `db:seed` (`seed`) |
| Routes         | `route:list [--json] [--method=] [--path=] [--name=]`                                                                                              |
| Config         | `env`, `config:show`, `config:cache`, `config:clear`, `doctor [--json]`                                                                            |
| Events         | `event:list`                                                                                                                                       |
| Queue          | `queue:work`, `queue:failed`, `queue:retry`, `queue:clear`                                                                                         |
| Scheduler      | `schedule:list`, `schedule:run`, `schedule:work`                                                                                                   |
| Workflows      | `workflows:work [--concurrency=]` (Postgres-backed durable worker)                                                                                 |
| Storage/search | `storage:sync`, `storage:clear`, `search:reindex`                                                                                                  |
| MCP            | `mcp`, `mcp:print-config`                                                                                                                          |
| Toolchain      | `dev`, `build`, `test`, `task`                                                                                                                     |

## `make:*` generators

`make:<kind> {name?}` for all **20** registered kinds (`config`, `service`,
`model`, `controller`, `middleware`, `contract`, `policy`, `gate`, `job`, `task`,
`workflow`, `event`, `listener`, `mail`, `factory`, `migration`, `seeder`, `page`,
`mcp-tool`, `command`), plus the composite `make:crud`. `make:model -m -f -s
-c -p` / `--all`. `--force`, `--dry-run`, `--check`, `--test`. A generated test
imports the new module and asserts a unit is defined — it is not a
tautological `expect(true)`. Nested names like `Admin/User`. External stubs in
`stubs/<kind>.stub`. `writeConstruct` is async; `planConstruct` computes
without writing. `stub:publish`, `stub:list`.

## `kwiva new` (alias `create`)

Writes a runnable app: pinned `@kwiva/*` dependencies, a strict standalone
`tsconfig.json`, `bootstrap/app.ts`, `bootstrap/server.ts` (using `startApp`
from `@kwiva/cli`), typed config sections, a welcome controller, a first
`withApp` test, README, `.gitignore` and `.env.example`. No manual edits are
needed to install, typecheck, test or serve `GET /`.

The release probe `bun run verify:scaffold` packs every `@kwiva/*` tarball,
installs the packed CLI, runs `kwiva new`, installs the generated app from those
tarballs, typechecks and tests it, then boots both `kwiva dev` and
`bootstrap/server.ts` to check `GET /`. `bun run verify:pack` covers the CLI
binary alone.

## Programmatic API

```ts
const code = await callCommand("db:seed", { name: "Demo" }, { buffer: true });
// ctx.call("migrate"), ctx.callSilently("migrate:status")
```

`callCommand(name, params, { buffer })` returns exit code; `{ buffer: false }`
forwards live output. Lifecycle events: `ArtisanStartingEvent`,
`CommandStartingEvent`, `CommandFinishedEvent`. Emission is best-effort.
`queueCommand` is deferred (ADR-0135 D3).
