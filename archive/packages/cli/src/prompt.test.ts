import { afterEach, beforeEach, expect, test } from "bun:test"

import { NonInteractiveError, isInteractive, setCliFlags, text } from "./prompt.js"
import type { GlobalFlags } from "./flags.js"

const TTY = { isTTY: true } as typeof process.stdin
const NOTTY = { isTTY: false } as typeof process.stdin

function withStdin(stream: object, fn: () => Promise<void> | void): Promise<void> | void {
	const orig = Object.getOwnPropertyDescriptor(process, "stdin")!
	Object.defineProperty(process, "stdin", { value: stream, configurable: true })
	try {
		return fn()
	} finally {
		Object.defineProperty(process, "stdin", orig)
	}
}

/** Flags that keep a bare TTY interactive. */
const INTERACTIVE: GlobalFlags = { noColor: false, json: false, verbose: false }

beforeEach(() => {
	process.env.CI = ""
	delete process.env.NO_COLOR
	setCliFlags(INTERACTIVE)
})

test("isInteractive() is true on a TTY with default flags", () => {
	withStdin(TTY, () => expect(isInteractive()).toBe(true))
})

test("isInteractive() is false without a TTY", () => {
	withStdin(NOTTY, () => expect(isInteractive()).toBe(false))
})

test("isInteractive() is false under CI=true", () => {
	process.env.CI = "true"
	withStdin(TTY, () => expect(isInteractive()).toBe(false))
})

test("isInteractive() is false when --json is set", () => {
	setCliFlags({ ...INTERACTIVE, json: true })
	withStdin(TTY, () => expect(isInteractive()).toBe(false))
})

test("isInteractive() is false when --no-color is set", () => {
	setCliFlags({ ...INTERACTIVE, noColor: true })
	withStdin(TTY, () => expect(isInteractive()).toBe(false))
})

test("prompt helper fails fast with NonInteractiveError in CI, never hangs", async () => {
	process.env.CI = "true"
	withStdin(TTY, () => setCliFlags(INTERACTIVE))
	await expect(
		text({ message: "name?" }, "name"),
	).rejects.toThrow(NonInteractiveError)
})