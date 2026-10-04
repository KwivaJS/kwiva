// Clack-backed interactive prompting. See ADR-0023 and docs/framework/engineering/01-cli.md.
//
// Everything Clack does for `@kwiva/cli` goes through this module so that the
// engine is swappable behind one file. It also enforces the non-interactive
// contract: when stdin is not a TTY, or `--json`/`--no-color`/`CI=true` are in
// effect, prompt helpers fail fast with a `NonInteractiveError` instead of
// hanging (B004 acceptance criterion).

import * as clack from "@clack/prompts"
import type {
	ConfirmOptions,
	MultiSelectOptions,
	Option,
	SelectOptions,
	Task,
	TextOptions,
} from "@clack/prompts"
import type { GlobalFlags } from "./flags.js"

// Re-export the cancellation-guard.
export const isCancel = clack.isCancel

export const intro = clack.intro
export const outro = clack.outro

let activeFlags: GlobalFlags = { noColor: false, json: false, verbose: false }

/** Record the parsed global flags before any prompt runs. Called by the router. */
export function setCliFlags(flags: GlobalFlags): void {
	activeFlags = flags
}

/**
 * True when the current environment is safe for interactive prompting.
 *
 * Returns `false` (heads-up) when `--json`, `--no-color`, `NO_COLOR`, or
 * `CI` is set, or when stdin is not a TTY. Follows ADR-0011's "colors only
 * in TTY, NO_COLOR respected" and treats those signals as headless.
 *
 * @returns `true` when interactive prompting is safe.
 *
 * @see NonInteractiveError
 */
export function isInteractive(): boolean {
	if (activeFlags.json || activeFlags.noColor) return false
	const ci = process.env.CI
	if (ci != null && ci !== "" && ci.toLowerCase() !== "false" && ci !== "0") return false
	if (process.env.NO_COLOR != null) return false
	return Boolean(process.stdin.isTTY)
}

/**
 * Thrown when a prompt is attempted in a non-interactive context.
 *
 * Enforces the CLI's non-interactive contract: in headless environments
 * prompts fail fast instead of hanging (B004 acceptance criterion).
 *
 * @see isInteractive
 */
export class NonInteractiveError extends Error {
	constructor(
		/** The missing required argument the prompt was trying to collect. */
		public readonly argName: string,
	) {
		super(
			`missing required argument "${argName}", and not running interactively ` +
			`(stdin is not a TTY or --json/--no-color/CI was set)`,
		)
		this.name = "NonInteractiveError"
	}
}

function ensureInteractive(argName: string): void {
	if (!isInteractive()) throw new NonInteractiveError(argName)
}

// ---------------------------------------------------------------------------
// Styled output primitives
// ---------------------------------------------------------------------------

export const log: {
	message: (message?: string, opts?: { symbol?: string }) => void
	info: (message: string) => void
	success: (message: string) => void
	step: (message: string) => void
	warn: (message: string) => void
	warning: (message: string) => void
	error: (message: string) => void
} = clack.log

// ---------------------------------------------------------------------------
// Prompt helpers — all throw NonInteractiveError when headless
// ---------------------------------------------------------------------------

/**
 * Prompt for a single line of text.
 *
 * @param opts - Clack text prompt options.
 * @param argName - Name of the argument for error reporting (default `"input"`).
 * @returns The entered string.
 *
 * @throws `NonInteractiveError` (as `CancelError`) when cancelled or headless.
 *
 * @see NonInteractiveError
 */
export async function text(
	opts: TextOptions,
	argName = "input",
): Promise<string> {
	ensureInteractive(argName)
	const result = await clack.text(opts)
	if (isCancel(result)) return promptCancelled(argName)
	return result
}

/**
 * Prompt for a single selection from a list.
 *
 * @typeParam Value - The option's value type.
 * @param opts - Clack select prompt options.
 * @param argName - Name of the argument for error reporting (default `"selection"`).
 * @returns The chosen value.
 *
 * @throws `NonInteractiveError` (as `CancelError`) when cancelled or headless.
 *
 * @see NonInteractiveError
 */
export async function select<Value>(
	opts: SelectOptions<Value>,
	argName = "selection",
): Promise<Value> {
	ensureInteractive(argName)
	const result = await clack.select<Value>(opts)
	if (isCancel(result)) return promptCancelled<Value>(argName)
	return result
}

/**
 * Prompt for multiple selections from a list.
 *
 * @typeParam Value - The option's value type.
 * @param opts - Clack multiselect prompt options.
 * @param argName - Name of the argument for error reporting (default `"selection"`).
 * @returns The chosen values.
 *
 * @throws `NonInteractiveError` (as `CancelError`) when cancelled or headless.
 *
 * @see NonInteractiveError
 */
export async function multiselect<Value>(
	opts: MultiSelectOptions<Value>,
	argName = "selection",
): Promise<Value[]> {
	ensureInteractive(argName)
	const result = await clack.multiselect<Value>(opts)
	if (isCancel(result)) return promptCancelled<Value[]>(argName)
	return result
}

/**
 * Prompt for a yes/no confirmation.
 *
 * @param opts - Clack confirm prompt options.
 * @param argName - Name of the argument for error reporting (default `"confirmation"`).
 * @returns `true`/`false`.
 *
 * @throws `NonInteractiveError` (as `CancelError`) when cancelled or headless.
 *
 * @see NonInteractiveError
 */
export async function confirm(
	opts: ConfirmOptions,
	argName = "confirmation",
): Promise<boolean> {
	ensureInteractive(argName)
	const result = await clack.confirm(opts)
	if (isCancel(result)) return promptCancelled<boolean>(argName)
	return result
}

function promptCancelled<T>(argName: string): T {
	const err = new NonInteractiveError(argName)
	err.name = "CancelError"
	throw err
}

// ---------------------------------------------------------------------------
// Long-running-step feedback
// ---------------------------------------------------------------------------

/**
 * The long-running-step feedback handle.
 *
 * In headless environments all methods are no-ops so commands can proceed
 * without any visual side effects.
 */
export interface Spinner {
	/** Start the spinner with an optional message. */
	start(msg?: string): void
	/** Stop the spinner with an optional message and exit code. */
	stop(msg?: string, code?: number): void
	/** Update the spinner's message mid-flight. */
	message(msg?: string): void
}

/**
 * Create a progress spinner for long-running operations.
 *
 * Returns a no-op `Spinner` in headless environments.
 *
 * @returns A `Spinner` instance.
 */
export function spinner(): Spinner {
	if (!isInteractive()) {
		return { start: () => {}, stop: () => {}, message: () => {} }
	}
	return clack.spinner()
}

/**
 * Run a list of named tasks sequentially, rendering progress via Clack.
 *
 * In headless mode the tasks run directly (no visual rendering).
 *
 * @param list - The task list (each task must include a `task` function).
 */
export async function tasks(
	list: Task[],
): Promise<void> {
	if (isInteractive()) {
		await clack.tasks(list)
		return
	}
	// Headless: run the task functions directly.
	for (const task of list) {
		await task.task(() => {})
	}
}

/**
 * Cancel the current CLI session and exit.
 *
 * Renders the cancellation message via Clack.
 *
 * @param message - Optional message to display.
 */
export function cancel(message?: string): void {
	clack.cancel(message)
}

export type { ConfirmOptions, MultiSelectOptions, Option, SelectOptions, Task, TextOptions }