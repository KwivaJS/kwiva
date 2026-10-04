// Command router for the `kwiva` binary. See ADR-0023 and docs/framework/engineering/01-cli.md.
//
//   registration  register(name, handler, { description, flags })
//   dispatch      kwiva <command> [...args] --global-flags
//   help          kwiva --help  → lists registered commands
//   version       kwiva --version → prints the CLI's own version
//   did-you-mean  kwiva nott-a-command → suggests the nearest registered name

import leven from "leven"

import { NonInteractiveError, setCliFlags } from "./prompt.js"
import { parseGlobalFlags, type GlobalFlags } from "./flags.js"
import cliPkg from "../package.json" with { type: "json" }
import { configureLogger } from "@kwiva/core"

/**
 * The context handed to a command handler.
 *
 * @see CommandDefinition
 */
export interface CommandHandlerContext {
	/** The parsed global flags. */
	flags: GlobalFlags
	/** Positional tokens after the command name (excluding `--flag`s). */
	positional: string[]
}

/**
 * A registered command.
 *
 * @see register
 * @see defineCommand
 */
export interface CommandDefinition {
	/** One-line description shown in `kwiva --help`. */
	description: string
	/** The command body. May return an explicit exit code. */
	handler: (ctx: CommandHandlerContext) => number | void | Promise<number | void>
}

const COMMANDS = new Map<string, CommandDefinition>()

/**
 * Register a command.
 *
 * Later registrations replace earlier ones, enabling app-defined commands to
 * override built-ins (per engineering/01-cli.md: built-ins first, then app
 * console commands, then modules).
 *
 * @param name - The command name (the token after `kwiva`).
 * @param def - The command definition.
 *
 * @see defineCommand
 * @see commands
 */
export function register(name: string, def: CommandDefinition): void {
	COMMANDS.set(name, def)
}

/**
 * All registered commands as a read-only map.
 *
 * @returns The command registry (name → definition, in registration order).
 *
 * @see register
 */
export function commands(): ReadonlyMap<string, CommandDefinition> {
	return COMMANDS
}

/**
 * App-facing factory form (ADR-0019).
 *
 * Registers the command and returns its definition. B0xx's
 * `src/app/console/` auto-discovery feeds this to `register`.
 *
 * @param name - The command name.
 * @param def - The command definition.
 * @returns The same definition, now registered.
 *
 * @see register
 */
export function defineCommand(
	name: string,
	def: CommandDefinition,
): CommandDefinition {
	register(name, def)
	return def
}

// Proof-of-life command: `kwiva version` (B004). `kwiva --version` is handled
// as a universal flag in `run()` below.
register("version", {
	description: "print the installed @kwiva/cli version",
	handler: () => {
		process.stdout.write(versionText(cliVersion()) + "\n")
		return 0
	},
})

// ---------------------------------------------------------------------------
// Did-you-mean (ADR-0011 friendly errors)
// ---------------------------------------------------------------------------

/**
 * Find the nearest registered command within `maxDistance` edits (via `leven`).
 *
 * Powers the "Did you mean …?" suggestion for unknown commands.
 *
 * @param name - The (misspelled) command name.
 * @param maxDistance - Maximum Levenshtein distance to accept (default `3`).
 * @returns The nearest matching command name, or `undefined`.
 */
export function suggest(name: string, maxDistance = 3): string | undefined {
	let best: string | undefined
	let bestDist = maxDistance + 1
	for (const candidate of COMMANDS.keys()) {
		const d = leven(name.toLowerCase(), candidate.toLowerCase())
		if (d < bestDist) {
			bestDist = d
			best = candidate
		}
	}
	return bestDist <= maxDistance ? best : undefined
}

// ---------------------------------------------------------------------------
// Help / version
// ---------------------------------------------------------------------------

/**
 * Render the top-level help text listing every registered command.
 *
 * @returns The help string with usage, commands, and global flags.
 */
export function helpText(): string {
	const lines: string[] = []
	lines.push("kwiva — the Kwiva CLI (docs/framework/engineering/01-cli.md)")
	lines.push("")
	lines.push("Usage: kwiva <command> [args...] [global flags]")
	lines.push("")
	lines.push("Commands:")
	for (const [name, def] of [...COMMANDS.entries()].sort(([a], [b]) => a.localeCompare(b))) {
		lines.push(`  ${name.padEnd(22)} ${def.description}`)
	}
	lines.push("")
	lines.push("Global flags:")
	lines.push("  --env <file>    load environment from the given file")
	lines.push("  --no-color      disable ANSI colors")
	lines.push("  --json          machine-readable output where sensible")
	lines.push("  --verbose       increase diagnostic verbosity")
	lines.push("  --help          show this help")
	lines.push("  --version       show the CLI version")
	return lines.join("\n")
}

/**
 * Render the `kwiva <version>` line.
 *
 * @param version - The version string (e.g. `"0.1.0"`).
 * @returns `"kwiva <version>"`.
 */
export function versionText(version: string): string {
	return `kwiva ${version}`
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Run the CLI. Returns the process exit code. Never throws for command-level
 * errors: handler failures and unknown commands map to nonzero codes.
 */
export async function run(argv: readonly string[] = process.argv.slice(2)): Promise<number> {
	const { flags, rest, help, version } = parseGlobalFlags(argv)
	setCliFlags(flags)

	// Enable pretty logging for all CLI commands unless --json (machine output).
	// --no-color strips ANSI; NO_COLOR env and non-TTY auto-detected by logger.
	configureLogger({ pretty: !flags.json, minLevel: "info", color: !flags.noColor })

	const [rawName, ...positional] = rest

	// `kwiva --version` / `kwiva --help` are universal and work without a command.
	if (version || rawName === "--version") {
		process.stdout.write(versionText(cliVersion()) + "\n")
		return 0
	}
	if (help || rawName === "--help" || rawName === undefined) {
		process.stdout.write(helpText() + "\n")
		return 0
	}

	const def = COMMANDS.get(rawName)
	if (def === undefined) {
		const hint = suggest(rawName)
		process.stderr.write(`kwiva: unknown command "${rawName}"\n`)
		if (hint !== undefined) {
			process.stderr.write(`\nDid you mean "${hint}"?\n`)
		}
		process.stderr.write(`\nRun "kwiva --help" for the list of commands.\n`)
		return 1
	}

	try {
		const result = await def.handler({ flags, positional })
		return typeof result === "number" ? result : 0
	} catch (err) {
		if (err instanceof NonInteractiveError) {
			process.stderr.write(`kwiva: ${err.message}\n`)
			return 1
		}
		process.stderr.write(`kwiva: command "${rawName}" failed: ${(err instanceof Error ? err.message : String(err))}\n`)
		return 1
	}
}

// Version is read from @kwiva/cli's own package.json so `kwiva --version`
// stays in lockstep with the installed binary.
function cliVersion(): string {
	return cliPkg.version
}