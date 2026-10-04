// Global CLI-flag parsing for `kwiva`. See docs/framework/engineering/01-cli.md.
//
// Global flags shared by every command:
//   --env <file>   load environment from the given file before running
//   --no-color     disable ANSI colors (ADR-0011: colors only in TTY)
//   --json         machine-readable output where sensible
//   --verbose      increase diagnostic verbosity
// Plus the universal --help / --version handled by the router.
//
// Parsing uses Node's built-in `util.parseArgs` (zero-dependency, maintained
// with the runtime). `strict: false` lets command-specific flags pass through.

import { parseArgs } from "node:util"

/**
 * Global flags shared by every command.
 *
 * Populated from `kwiva`'s universal global flags:
 *
 * - `--env <file>` → `env` — load the given environment file before running
 * - `--no-color` → `noColor` — disable ANSI colors (ADR-0011: colors only in TTY)
 * - `--json` → `json` — machine-readable output where sensible
 * - `--verbose` → `verbose` — increase diagnostic verbosity
 *
 * The universal `--help`/`--version` flags are handled by the router (not a
 * `GlobalFlags` field).
 *
 * @see parseGlobalFlags
 */
export interface GlobalFlags {
	/** Environment file to load before running (`--env <file>`). */
	env?: string
	/** Disable ANSI colors (`--no-color`). */
	noColor: boolean
	/** Machine-readable output (`--json`). */
	json: boolean
	/** Increase diagnostic verbosity (`--verbose`). */
	verbose: boolean
}

/**
 * The default global flags (all falsy) used before/without parsing.
 *
 * @see GlobalFlags
 */
export const DEFAULT_FLAGS: GlobalFlags = {
	noColor: false,
	json: false,
	verbose: false,
}

const OPTIONS = {
	env: { type: "string" },
	"no-color": { type: "boolean" },
	json: { type: "boolean" },
	verbose: { type: "boolean" },
	help: { type: "boolean", short: "h" },
	version: { type: "boolean", short: "v" },
} as const

/**
 * The result of parsing `argv` into global flags and command tokens.
 *
 * @see parseGlobalFlags
 */
export interface ParsedGlobalFlags {
	/** The parsed global flags. */
	flags: GlobalFlags
	/** Positional tokens (command name first, then its args). */
	rest: string[]
	/** Whether `--help` (or `-h`) was passed. */
	help: boolean
	/** Whether `--version` (or `-v`) was passed. */
	version: boolean
}

/**
 * Split `argv` into global flags and the remaining command tokens.
 *
 * Parsing uses Node's built-in `util.parseArgs` (zero-dependency, maintained
 * with the runtime) with `strict: false` so command-specific flags pass
 * through to the command handler. Later tokens override earlier ones
 * (standard `parseArgs` behaviour).
 *
 * @param argv - The raw arguments (usually `process.argv.slice(2)`).
 * @returns Global flags and the remaining positional tokens.
 */
export function parseGlobalFlags(argv: readonly string[]): ParsedGlobalFlags {
	const { values, positionals } = parseArgs({
		args: [...argv],
		options: OPTIONS,
		allowPositionals: true,
		strict: false,
	})

	const flags: GlobalFlags = {
		noColor: values["no-color"] === true,
		json: values.json === true,
		verbose: values.verbose === true,
	}
	if (typeof values.env === "string") flags.env = values.env

	return {
		flags,
		rest: [...positionals],
		help: values.help === true,
		version: values.version === true,
	}
}
