// definePage + loader/SSR orchestration tests.
// See docs/framework/frontend/01-routing.md and frontend/02-ssr.md.

import { describe, expect, test } from "bun:test"
import { redirect, stream } from "@kwiva/router"
import type { StandardSchema as Schema } from "@kwiva/schema"

import { definePage } from "./define-page.js"
import { loadPage } from "./load-page.js"
import { renderPage } from "./ssr.js"
import { deserializeState, extractState, serializeState, stateScript } from "./state.js"

const numberish: Schema<{ page: number }> = {
	"~standard": {
		version: 1,
		vendor: "test",
		validate: (value: unknown) => {
			const record = value as Record<string, unknown>
			const page = Number(record.page)
			return Number.isNaN(page) ? { issues: [{ message: "invalid page", path: ["page"] }] } : { value: { page } }
		},
	},
} as unknown as Schema<{ page: number }>

describe("definePage", () => {
	test("is identity and preserves config", () => {
		const page = definePage({ component: () => null })
		expect(page.component).toBeFunction()
	})
})

describe("loadPage", () => {
	test("validates search, runs beforeLoad → loader → head", async () => {
		const order: string[] = []
		const page = definePage({
			validateSearch: numberish,
			beforeLoad: () => void order.push("guard"),
			loader: ({ params, search }) => {
				order.push("loader")
				return { id: params.id, page: (search as { page: number }).page }
			},
			head: ({ loaderData }) => ({ title: `Post ${loaderData.id}` }),
		})
		const result = await loadPage(page, { params: { id: "7" }, search: "?page=2", pathname: "/posts/7" })
		expect(order).toEqual(["guard", "loader"])
		expect(result.search).toEqual({ page: 2 })
		expect(result.loaderData).toEqual({ id: "7", page: 2 })
		expect(result.head?.title).toBe("Post 7")
	})

	test("invalid search throws before the loader runs", async () => {
		let ran = false
		const page = definePage({
			validateSearch: numberish,
			loader: () => {
				ran = true
				return {}
			},
		})
		await expect(loadPage(page, { search: "?page=nope" })).rejects.toThrow()
		expect(ran).toBe(false)
	})

	test("beforeLoad can redirect", async () => {
		const page = definePage({
			beforeLoad: () => {
				throw redirect({ to: "/login" })
			},
		})
		await expect(loadPage(page)).rejects.toThrow("redirect")
	})

	test("client + session reach the loader", async () => {
		const page = definePage({
			loader: ({ client, session }) => ({ client, session }),
		})
		const client = { posts: {} }
		const result = await loadPage(page, { client, session: { userId: "u1" } })
		expect(result.loaderData).toEqual({ client, session: { userId: "u1" } })
	})
})

describe("SSR", () => {
	test("renderPage resolves deferreds and injects state", async () => {
		const page = definePage({
			loader: () => ({ post: "hello", comments: stream(Promise.resolve([1, 2])) }),
		})
		const result = await renderPage(
			page,
			{ pathname: "/posts/1", params: { id: "1" } },
			{
				render: (_page, data) =>
					`<html><body><h1>${(data.loaderData as { post: string }).post}</h1></body></html>`,
			},
		)
		expect(result.status).toBe(200)
		expect(result.html).toContain("<h1>hello</h1>")
		expect(result.html).toContain('id="kwiva:state"')
		expect((result.state.loaderData as { comments: number[] }).comments).toEqual([1, 2])
		const extracted = extractState(result.html)
		expect(extracted?.loaderData).toEqual(result.state.loaderData)
	})

	test("injectState:false leaves the HTML untouched", async () => {
		const page = definePage({ loader: () => ({ ok: true }) })
		const result = await renderPage(page, {}, { render: () => "<html><body></body></html>", injectState: false })
		expect(result.html).not.toContain("kwiva:state")
	})
})

describe("state", () => {
	test("serialize/deserialize preserves Dates", () => {
		const state = {
			pathname: "/",
			search: {},
			loaderData: { when: new Date("2026-01-01T00:00:00.000Z") },
		}
		const json = serializeState(state)
		const restored = deserializeState(json)
		expect((restored?.loaderData as { when: Date }).when).toBeInstanceOf(Date)
	})

	test("stateScript escapes `<`", () => {
		const script = stateScript({ pathname: "/", search: {}, loaderData: { html: "</script>" } })
		expect(script).toContain("\\u003c")
	})
})
