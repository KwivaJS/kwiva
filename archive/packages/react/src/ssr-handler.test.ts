// Wave B — SSR request handler: streams HTML and appends dehydrated state
// (loader data + data-hook query cache).

import { describe, expect, test } from "bun:test"
import { createElement } from "react"

import { definePage } from "./define-page.js"
import { createQueryClient, resourceQueryOptions, type DataClient } from "./query.js"
import { createSsrHandler } from "./ssr-handler.js"
import { extractState } from "./state.js"

const client: DataClient = {
	todos: {
		list: async () => ({ data: { data: [{ id: "1", title: "a" }], total: 1, page: 1, lastPage: 1 } }),
		get: async (id) => ({ data: { id } }),
		create: async () => ({ data: {} }),
		update: async () => ({ data: {} }),
		delete: async () => ({ data: null }),
	},
}

describe("Wave B SSR handler", () => {
	test("streams HTML and dehydrates loader + query state", async () => {
		const queryClient = createQueryClient()
		await queryClient.prefetchQuery(resourceQueryOptions(client, "todos"))

		const Home = () => createElement("h1", null, "ssr home")
		const handler = createSsrHandler({
			pages: [{ path: "/", page: definePage({ component: Home, loader: () => ({ title: "T" }) }) }],
			client,
			queryClient,
		})

		const response = await handler(new Request("http://kwiva.test/"))
		expect(response.headers.get("content-type")).toContain("text/html")
		const html = await response.text()
		expect(html).toContain("ssr home")

		const state = extractState(html)
		expect(state?.loaderData).toEqual({ title: "T" })
		expect(state?.query).toBeDefined()
	})
})
