// Interim UC-2 API test. Uses @kwiva/client directly against the in-process
// handler; upgraded to `withApp`/`createTestClient` in B020.
import { beforeEach, expect, test } from "bun:test"

import { createClient } from "@kwiva/client"
import { models, resetModels } from "@kwiva/data"
import { compose, generateModelRoutes } from "@kwiva/http"

import Todos from "../src/app/models/todos.js"

const handler = compose({ routes: generateModelRoutes(models()) })
const client = createClient({ models: { todos: Todos }, handler })

beforeEach(() => {
	resetModels()
})

test("create + list a todo", async () => {
	const created = await client.todos.create({ title: "Ship v1" })
	expect(created.error).toBeUndefined()

	const { data } = await client.todos.list()
	expect(data!.total).toBe(1)
	expect(data!.data[0]!.title).toBe("Ship v1")
	expect(data!.data[0]!.done).toBe(false)
})

test("validation rejects an empty title", async () => {
	const result = await client.todos.create({ title: "" })
	expect(result.error?.code).toBe("VALIDATION")
})
