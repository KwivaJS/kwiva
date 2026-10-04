import { afterEach, expect, test } from "bun:test"

import { parseGlobalFlags } from "./flags.js"
import { NonInteractiveError } from "./prompt.js"
import { defineCommand, helpText, run, suggest, versionText } from "./router.js"

const COMMAND_NAMES = ["make:app", "make:model", "doctor", "upgrade", "version"]

// Give suggest() a stable candidate set independent of other tests.
defineCommand("doctor", { description: "doctor", handler: () => 0 })
defineCommand("make:model", { description: "make:model", handler: () => 0 })

afterEach(() => {
	// run() may have registered nothing; keep the module-level map clean between
	// tests by re-registering our probe set below in the tests that need it.
})

test("parseGlobalFlags separates global flags from positionals", () => {
	const { flags, rest } = parseGlobalFlags(["deploy", "--env", ".env.prod", "--no-color", "--verbose", "web"])
	expect(flags).toEqual({ env: ".env.prod", noColor: true, json: false, verbose: true })
	expect(rest).toEqual(["deploy", "web"])
})

test("parseGlobalFlags supports --env=<file> and flag-after-positional", () => {
	const { flags, rest } = parseGlobalFlags(["new", "api", "--env=.env", "--json"])
	expect(flags.env).toBe(".env")
	expect(flags.json).toBe(true)
	expect(rest).toEqual(["new", "api"])
})

test("helpText lists registered commands", () => {
	expect(helpText()).toContain("Usage: kwiva <command>")
	expect(helpText()).toContain("--no-color")
	expect(helpText()).toContain("--verbose")
})

test("versionText renders the CLI version", () => {
	expect(versionText("0.0.1")).toBe("kwiva 0.0.1")
})

test("run(--version) prints the version and exits 0", async () => {
	const originalWrite = process.stdout.write
	let captured = ""
	process.stdout.write = ((chunk: string) => {
		captured += chunk
		return true
	}) as typeof process.stdout.write
	try {
		const code = await run(["--version"])
		expect(code).toBe(0)
		expect(captured).toMatch(/^kwiva \d+\.\d+\.\d+/)
	} finally {
		process.stdout.write = originalWrite
	}
})

test("run(no args) prints help and exits 0", async () => {
	const originalWrite = process.stdout.write
	let captured = ""
	process.stdout.write = ((chunk: string) => {
		captured += chunk
		return true
	}) as typeof process.stdout.write
	try {
		const code = await run([])
		expect(code).toBe(0)
		expect(captured).toContain("Usage: kwiva <command>")
	} finally {
		process.stdout.write = originalWrite
	}
})

test("run(unknown command) prints did-you-mean and exits nonzero", async () => {
	const originalErr = process.stderr.write
	let captured = ""
	process.stderr.write = ((chunk: string) => {
		captured += chunk
		return true
	}) as typeof process.stderr.write
	try {
		const code = await run(["docotor"])
		expect(code).toBe(1)
		expect(captured).toContain("unknown command")
		expect(captured).toContain("doctor")
	} finally {
		process.stderr.write = originalErr
	}
})

test("run dispatches a registered command and passes positional args", async () => {
	let handled: unknown
	defineCommand("probe-stub", {
		description: "test probe",
		handler: (ctx) => {
			handled = ctx
			return 3
		},
	})
	const code = await run(["probe-stub", "alpha", "beta"])
	expect(code).toBe(3)
	handled = handled as { positional: string[]; flags: { verbose: boolean } }
	expect((handled as { positional: string[] }).positional).toEqual(["alpha", "beta"])
	expect((handled as { flags: { verbose: boolean } }).flags.verbose).toBe(false)
})

test("handler exceptions surface as a nonzero exit", async () => {
	defineCommand("boom-stub", {
		description: "throws",
		handler: () => {
			throw new NonInteractiveError("x")
		},
	})
	const code = await run(["boom-stub"])
	expect(code).toBe(1)
})

test("suggest() finds the nearest registered command", () => {
	expect(suggest("docotr")).toBe("doctor")
	expect(suggest("make:mdel")).toBe("make:model")
	expect(suggest("totally-unrelated")).toBeUndefined()
})