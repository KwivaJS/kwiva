# CLI reference

The `kwiva` binary ships in `@kwivajs/cli`. Application commands live in
`src/app/commands/` and are discovered by `defineApp` (ADR-0013). The command
contract is `defineCommand({ signature, handle(ctx) })` (ADR-0133); rendering
and I/O are centralized in `@kwivajs/cli` (ADR-0134); programmatic dispatch and
lifecycle events are exposed by the command bus (ADR-0135).

## Kwiva Framework identity, version, and banner

The product is **Kwiva Framework**; `kwiva` is the executable, and
`@kwivajs/cli` is the npm package. `@kwivajs/cli/package.json` is the source of
truth for `CLI_VERSION` (currently `0.3.0`); do not maintain a second hardcoded
version. `@kwivajs/core` has its own independent package version.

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
import { defineCommand } from "@kwivajs/core";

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
only when supplied. `@kwivajs/cli` exposes `renderBanner` for pure banner
rendering.

## Output

`ctx.io` provides `line`, `info`, `success`, `warn`, `error`, `note`, `json`,
`table`, `task`, `twoColumnDetail`, `progress`. `ctx.input` provides `ask`,
`confirm`, `select`, `secret`. Spinner/progress and prompting are suppressed in
non-interactive/JSON/quiet modes. Framework output never writes ad-hoc
`console.log`; `@kwivajs/cli` owns `@clack/prompts`, `yoctocolors`, and
`cli-table3`. `mcp` keeps stdout for the protocol and sends diagnostics to
stderr.

## Canonical commands

| Area           | Commands                                                                                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discovery      | `list`, `help <cmd>`, `about [--json]`, `version`, `--version`, `-V`, `-h`/`--help`                                                                               |
| Scaffolding    | `new` (`create`), `kwiva make:*`, `make:crud`, `key:generate`                                                                                                     |
| i18n           | `make:lang <locale> [--force]`, `lang:list [--json]`                                                                                                              |
| Stubs          | `stub:publish`, `stub:list`, `--force`, `--dry-run`, `--check`, `--test`                                                                                          |
| Database       | `migrate`, `migrate:generate`, `migrate:status`, `migrate:rollback` (`migrate:down`), `db:migrate`, `db:status`, `db:rollback`, `db:seed` (`seed`)                |
| Routes         | `route:list [--json] [--method=] [--path=] [--name=]`                                                                                                             |
| Agent/inspect  | `request <path> [--method=GET] [--json=] [--header=*] [--body=]`, `snapshot [--out=] [--only=]`, `diff <snapshot> [--json]`, `benchmark [--runs=1000] [--path=/]` |
| Config         | `env`, `config:show`, `config:cache`, `config:clear`, `doctor [--json]`                                                                                           |
| Events         | `event:list`                                                                                                                                                      |
| Queue          | `queue:work`, `queue:failed`, `queue:retry`, `queue:clear`                                                                                                        |
| Scheduler      | `schedule:list`, `schedule:run`, `schedule:work`                                                                                                                  |
| Workflows      | `workflows:work [--concurrency=]` (Postgres-backed durable worker)                                                                                                |
| Storage/search | `storage:sync`, `storage:clear`, `search:reindex`                                                                                                                 |
| MCP            | `mcp`, `mcp:print-config`                                                                                                                                         |
| Panel/UI       | `panel:install`, `panel:build`, `panel:doctor`, `ui:add <name>`, `ui:diff`, `ui:gallery`                                                                          |
| Maintenance    | `down [--message=] [--retry=] [--allow=]`, `up`, `maintenance:status [--json]`                                                                                    |
| Toolchain      | `dev [--port=] [--host=] [--max-body=] [--idle-timeout=] [--reuse-port] [--proxy=]`, `build [--out=] [--minify] [--prerender]`, `test`, `task`                    |

Agent/inspect commands run the app in-process (no port) and are designed for
machine consumption: `route:list --json` is the route manifest,
`request --json` prints `{ status, headers, body }`, `snapshot` records JSONL,
`diff` exits non-zero when a response changed, and `benchmark` prints
mean/p50/p95 timings. `prerenderApp` and `createDevProxy` are also exported
from `@kwivajs/cli`, and `serverFetch` from `@kwivajs/http` calls the app's own
routes in-process.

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

Writes a runnable app: pinned `@kwivajs/*` dependencies, a strict standalone
`tsconfig.json`, `bootstrap/app.ts` (boot declarations applied by the shared
boot seam), typed config sections, a welcome controller, a first
`withApp` test, README, `.gitignore` and `.env.example`. No manual edits are
needed to install, typecheck, test or serve `GET /`.

The release probe `bun run verify:scaffold` packs every `@kwivajs/*` tarball,
installs the packed CLI, runs `kwiva new`, installs the generated app from those
tarballs, typechecks and tests it, then boots both `kwiva dev` and
`kwiva serve` to check `GET /`. `bun run verify:pack` covers the CLI binary
alone.

## Panel and UI-kit commands

Panel commands are registered in `@kwivajs/cli` and share one loader: they read
`src/config/panel.ts` and the Panel descriptors discovered under
`src/app/panel/` (including mirrored module folders). None of them accepts
options.

- `panel:install` loads the config and manifest (falling back to `/panel` when
  no config exists), writes one layout per Panel base to
  `src/ui/layouts/<base>/index.tsx`, writes the `src/config/panel.ts` stub when it
  is missing, and adds `/src/ui/pages/<primary base>/` to `.gitignore` when
  absent. Existing layouts and config are left untouched, so it is safe to
  re-run.
- `panel:build` builds the manifest from the config, discovered Panel
  descriptors and models, then emits deterministic page modules under
  `src/.kwiva/pages/<base>/`: the dashboard index, per-resource list/create/detail/
  edit pages, custom and feature pages, ops pages for enabled features,
  import/export pages, `nav.gen.ts`, and a dashboard index for every additional
  Panel base. Only changed files are written. With no config it prints
  `panel: no src/config/panel.ts`; with `enabled: false` it prints
  `panel: disabled`.
- `panel:doctor` loads the same inputs and reports: no manifest, duplicate Panel
  base paths, duplicate descriptor keys, duplicate resource slugs, resource
  slugs reserved by Panel routes (`pages`, `tools`, `settings`,
  `notifications`, `audit`, `search`, `imports`, `exports`, `_rpc`), an unknown
  `defaultPanel`, and missing layout files. Errors make it print
  `panel:doctor failed` (`ok: false`); missing layouts, missing descriptors and
  a disabled dashboard/global search are warnings, and a run without errors
  prints `panel:doctor ok`.
- `ui:add <name>` copies the ui-kit primitive source for `<name>` into
  `src/ui/components/` and rewrites its relative imports to `@kwivajs/ui-kit`.
- `ui:diff` lists the local ui-kit overrides in `src/ui/components/` as a JSON
  array.
- `ui:gallery` lists the app's gallery files in `src/ui/gallery/` as a JSON
  array.

## Programmatic API

```ts
const code = await callCommand("db:seed", { name: "Demo" }, { buffer: true });
// ctx.call("migrate"), ctx.callSilently("migrate:status")
```

`callCommand(name, params, { buffer })` returns exit code; `{ buffer: false }`
forwards live output. Lifecycle events: `ArtisanStartingEvent`,
`CommandStartingEvent`, `CommandFinishedEvent`. Emission is best-effort.
`queueCommand` is deferred (ADR-0135 D3).
