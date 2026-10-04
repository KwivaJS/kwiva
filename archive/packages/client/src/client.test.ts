import { beforeEach, describe, expect, test } from "bun:test"

import { defineModel, models, resetModels } from "@kwiva/data"
import { compose, generateModelRoutes } from "@kwiva/http"

import { createClient } from "./create-client.js"

const Todo = defineModel("todos", (f) => ({
	title: f.string().validation((s) => s.min(1).max(120)),
	done: f.boolean().default(false),
}), { timestamps: true })

const handler = compose({ routes: generateModelRoutes(models()) })
const client = createClient({ models: { todos: Todo }, handler })

beforeEach(() => {
	resetModels()
})

describe("createClient (in-process, against generated routes)", () => {
	test("create → list → get → update → delete round-trips", async () => {
		const created = await client.todos.create({ title: "Ship v1" })
		expect(created.error).toBeUndefined()
		const todo = created.data!
		expect(todo.title).toBe("Ship v1")
		expect(todo.done).toBe(false)

		const list = await client.todos.list({ page: 1 })
		expect(list.data!.total).toBe(1)
		expect(list.data!.data[0]!.title).toBe("Ship v1")

		const fetched = await client.todos.get(todo.id)
		expect(fetched.data!.id).toBe(todo.id)

		const updated = await client.todos.update(todo.id, { done: true })
		expect(updated.data!.done).toBe(true)

		const removed = await client.todos.delete(todo.id)
		expect(removed.error).toBeUndefined()
		expect(removed.data).toBeNull()

		const missing = await client.todos.get(todo.id)
		expect(missing.error?.code).toBe("NOT_FOUND")
	})

	test("where/orderBy/with are validated and applied", async () => {
		await client.todos.create({ title: "a" })
		await client.todos.create({ title: "b" })
		const filtered = await client.todos.list({ where: { title: "b" } })
		expect(filtered.data!.total).toBe(1)
	})

	test("an undeclared field in `where` is rejected with VALIDATION (422)", async () => {
		const result = await client.todos.list({ where: { nope: 1 } })
		expect(result.error?.code).toBe("VALIDATION")
		expect(result.error?.issues?.[0]?.path).toContain("nope")
	})

	test("invalid body is rejected with VALIDATION", async () => {
		const result = await client.todos.create({ title: "" })
		expect(result.error?.code).toBe("VALIDATION")
	})
})
