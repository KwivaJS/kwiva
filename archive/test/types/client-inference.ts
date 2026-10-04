// B008 type-level test: the client infers model routes from the model row type
// with zero annotations at the call site, and errors are a discriminated union.
import { expectTypeOf, test } from "bun:test"

import { createClient, type ApiResponse, type Paginated } from "@kwiva/client"
import type { Model } from "@kwiva/data"

declare const Todo: Model<{ id: string; title: string; done: boolean }>
const client = createClient({ models: { todos: Todo }, handler: async () => new Response() })

type TodoRow = { id: string; title: string; done: boolean }

test("@kwiva/client — routes infer from the model row type", () => {
	expectTypeOf(client.todos).toHaveProperty("list")
	expectTypeOf(client.todos.get("id")).toEqualTypeOf<Promise<ApiResponse<TodoRow>>>()
	expectTypeOf(client.todos.create({ title: "x" })).toEqualTypeOf<Promise<ApiResponse<TodoRow>>>()
	expectTypeOf(client.todos.update("id", { done: true })).toEqualTypeOf<Promise<ApiResponse<TodoRow>>>()
	expectTypeOf(client.todos.delete("id")).toEqualTypeOf<Promise<ApiResponse<null>>>()
	expectTypeOf(client.todos.list({ page: 1 })).toEqualTypeOf<Promise<ApiResponse<Paginated<TodoRow>>>>()
})

test("@kwiva/client — error is a discriminated union", async () => {
	const result = await client.todos.get("bad-id")
	if (result.error !== undefined) {
		expectTypeOf(result.error.code).toEqualTypeOf<string>()
		expectTypeOf(result.data).toBeUndefined()
	} else {
		expectTypeOf(result.data).toEqualTypeOf<TodoRow>()
	}
})
