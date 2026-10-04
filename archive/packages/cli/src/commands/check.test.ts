// B013 — `kwiva check` orchestration (custom gates; external tools off in tests).

import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { runCheck } from "./check.js"

async function starter(files: Record<string, string>): Promise<string> {
	const cwd = await mkdtemp(join(tmpdir(), "kwiva-check-"))
	for (const [relative, contents] of Object.entries(files)) {
		const target = join(cwd, relative)
		await mkdir(join(target, ".."), { recursive: true })
		await writeFile(target, contents)
	}
	return cwd
}

describe("B013 kwiva check", () => {
	test("passes a clean starter app", async () => {
		const cwd = await starter({
			"src/app/models/todos.ts": `import { defineModel } from "@kwiva/data"\nexport default defineModel('todos', (f) => ({ title: f.string() }))\n`,
		})
		const result = await runCheck({ cwd, external: false })
		expect(result.violations).toEqual([])
		expect(result.ok).toBe(true)
	})

	test("fails when app code imports an engine directly", async () => {
		const cwd = await starter({
			"src/app/models/todos.ts": `import { eq } from "drizzle-orm"\nexport default defineModel('todos', (f) => ({ title: f.string() }))\n`,
		})
		const result = await runCheck({ cwd, external: false })
		expect(result.ok).toBe(false)
		expect(result.violations.some((v) => v.rule === "no-engine-imports")).toBe(true)
	})

	test("checks the 01-todo-app example cleanly (custom gates)", async () => {
		const cwd = fileURLToPath(new URL("../../../../examples/01-todo-app", import.meta.url))
		const result = await runCheck({ cwd, external: false })
		expect(result.violations).toEqual([])
	})
})
