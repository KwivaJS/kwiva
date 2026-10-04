import { describe, expect, test } from "bun:test"
import { fileURLToPath } from "node:url"

import { scanModels } from "./scan.js"

const fixtureDir = fileURLToPath(new URL("__fixtures__/scan", import.meta.url))

describe("scanModels", () => {
	test("discovers and imports model modules", async () => {
		const found = await scanModels({ cwd: fixtureDir, dir: "." })
		expect(found.map((model) => model.name)).toEqual(["scan_fixtures"])
	})

	test("returns an empty list for a missing directory", async () => {
		expect(await scanModels({ cwd: fixtureDir, dir: "does-not-exist" })).toEqual([])
	})
})
