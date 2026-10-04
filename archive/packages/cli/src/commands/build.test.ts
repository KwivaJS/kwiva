// B014 — build pipeline: server/binary entry generation (Nitro runs in smoke).

import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { generateBinaryEntry, generateServerEntry, binaryName } from "./build.js"
import { previewFile } from "./preview.js"

async function project(files: Record<string, string>): Promise<string> {
	const cwd = await mkdtemp(join(tmpdir(), "kwiva-build-"))
	for (const [relative, contents] of Object.entries(files)) {
		const target = join(cwd, relative)
		await mkdir(join(target, ".."), { recursive: true })
		await writeFile(target, contents)
	}
	return cwd
}

describe("B014 build", () => {
	test("generates a server entry with static model imports", async () => {
		const cwd = await project({
			"src/bootstrap/app.ts": `import { defineApp } from "@kwiva/http"\nexport const app = defineApp({})\n`,
			"src/app/models/todos.ts": `export default { name: "todos" }\n`,
		})
		const entry = await generateServerEntry(cwd)
		const source = await Bun.file(entry).text()
		expect(source).toContain("import { app } from")
		expect(source).toContain("models: [model0]")
		expect(source).toContain("listen: false")
	})

	test("throws when there is no bootstrap app", async () => {
		const cwd = await project({ "package.json": "{}" })
		await expect(generateServerEntry(cwd)).rejects.toThrow(/src\/bootstrap\/app\.ts/)
	})

	test("generates a listening binary entry", async () => {
		const cwd = await project({ "package.json": "{}" })
		const entry = await generateBinaryEntry(cwd)
		const source = await Bun.file(entry).text()
		expect(source).toContain('import handler from "./server"')
		expect(source).toContain("Bun.serve(")
	})

	test("derives a filesystem-safe binary name from a scoped package name", () => {
		expect(binaryName("@kwiva-example/01-todo-app")).toBe("01-todo-app")
		expect(binaryName("my app")).toBe("my-app")
	})

	test("preview points at the Nitro output", () => {
		const file = previewFile("C:/app")
		expect(file).toContain(".output")
		expect(file).toEndWith(".mjs")
	})
})
