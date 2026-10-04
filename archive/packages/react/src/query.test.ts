// Wave B — data-hook foundation: TanStack Query hidden engine (keys, options,
// SSR dehydrate/hydrate) + a server-render smoke for `useList`.

import { describe, expect, test } from "bun:test"
import { createElement } from "react"
import { renderToString } from "react-dom/server"

import {
	createQueryClient,
	dehydrateQueries,
	hydrateQueries,
	itemQueryKey,
	resourceQueryKey,
	resourceQueryOptions,
	type DataClient,
} from "./query.js"
import { QueryProvider, useList } from "./hooks.js"

const client: DataClient = {
	todos: {
		list: async () => ({ data: { data: [{ id: "1", title: "a" }], total: 1, page: 1, lastPage: 1 } }),
		get: async (id) => ({ data: { id, title: "a" } }),
		create: async () => ({ data: {} }),
		update: async () => ({ data: {} }),
		delete: async () => ({ data: null }),
	},
}

describe("Wave B data hooks", () => {
	test("createQueryClient applies Kwiva defaults", () => {
		const queryClient = createQueryClient()
		expect(queryClient.getDefaultOptions().queries?.staleTime).toBe(30_000)
	})

	test("prefetchQuery populates the shared list key", async () => {
		const queryClient = createQueryClient()
		await queryClient.prefetchQuery(resourceQueryOptions(client, "todos"))
		const cached = queryClient.getQueryData(resourceQueryKey("todos")) as { data?: { total?: number } }
		expect(cached.data?.total).toBe(1)
	})

	test("dehydrate → hydrate transfers the cache (no refetch)", async () => {
		const server = createQueryClient()
		await server.prefetchQuery(resourceQueryOptions(client, "todos"))
		const state = dehydrateQueries(server)
		const browser = createQueryClient()
		hydrateQueries(browser, state)
		expect(browser.getQueryData(resourceQueryKey("todos"))).toEqual(server.getQueryData(resourceQueryKey("todos")))
	})

	test("itemQueryKey scopes by id", () => {
		expect(itemQueryKey("todos", "42")).toEqual(["kwiva", "todos", "item", "42"])
	})

	test("useList server-renders from a prefetched cache", async () => {
		const queryClient = createQueryClient()
		await queryClient.prefetchQuery(resourceQueryOptions(client, "todos"))
		function Probe() {
			const query = useList(client, "todos")
			return createElement("pre", null, JSON.stringify(query.data ?? null))
		}
		const html = renderToString(createElement(QueryProvider, { client: queryClient }, createElement(Probe)))
		expect(html).toContain("total")
	})
})
