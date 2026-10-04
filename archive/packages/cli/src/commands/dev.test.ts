import { afterAll, beforeAll, expect, test } from "bun:test"
import { fileURLToPath } from "node:url"

import { bootstrapApp, type RunningApp } from "./dev.js"

const exampleDir = fileURLToPath(new URL("../../../../examples/01-todo-app", import.meta.url))
let app: RunningApp

beforeAll(async () => {
	app = await bootstrapApp({ cwd: exampleDir, port: 0 })
})

afterAll(() => {
	app.stop()
})

test("kwiva dev boots the example and serves generated CRUD over real HTTP", async () => {
	const created = await fetch(`${app.url}/api/todos`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ title: "over http" }),
	})
	expect(created.status).toBe(201)
	const row = (await created.json()) as { title: string; done: boolean; id: string }
	expect(row.title).toBe("over http")
	expect(row.done).toBe(false)

	// The in-memory DB is a process-wide singleton (shared with other boot
	// tests), so assert the created row is present rather than the total count.
	const list = (await (await fetch(`${app.url}/api/todos`)).json()) as {
		total: number
		data: Array<{ id: string }>
	}
	expect(list.data.map((entry) => entry.id)).toContain(row.id)
})

test("unmatched API route returns 404", async () => {
	const response = await fetch(`${app.url}/api/nope`)
	expect(response.status).toBe(404)
})
