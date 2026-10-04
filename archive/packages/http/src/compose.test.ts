import { describe, expect, test } from "bun:test"
import * as v from "valibot"

import { compose } from "./compose.js"
import { defineController } from "./controller/define-controller.js"
import { NotFoundError, ForbiddenError } from "./error.js"

const CreateBody = v.object({ title: v.pipe(v.string(), v.minLength(1)) })

const posts = defineController("posts", (c) => ({
	create: c.post(
		"/",
		({ body, set }) => {
			set.status = 201
			return { id: "p1", ...(body as Record<string, unknown>) }
		},
		{ body: CreateBody },
	),
	get: c.get("/:id", ({ params }) => ({ id: params.id })),
	list: c.get("/", ({ query }) => ({ q: query.q ?? null })),
	remove: c.delete("/:id", ({ set }) => {
		set.status = 204
		return null
	}),
	boom: c.get("/boom", () => {
		throw new NotFoundError("post", "nope")
	}),
	forbidden: c.get("/forbidden", () => {
		throw new ForbiddenError("posts.read")
	}),
	teapot: c.get("/teapot", ({ set }) => {
		set.headers["x-cache"] = "miss"
		return { ok: true }
	}),
}))

const app = compose([posts])

function post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
	return app(
		new Request(`http://kwiva.test${path}`, {
			method: "POST",
			headers: { "content-type": "application/json", ...headers },
			body: JSON.stringify(body),
		}),
	)
}

describe("compose(app) request pipeline", () => {
	test("a validated POST route returns the correct 201 response", async () => {
		const response = await post("/posts", { title: "Hello" })
		expect(response.status).toBe(201)
		expect(await response.json()).toEqual({ id: "p1", title: "Hello" })
		expect(response.headers.get("content-type")).toContain("application/json")
	})

	test("invalid input yields a VALIDATION (422) error shape", async () => {
		const response = await post("/posts", { title: "" })
		expect(response.status).toBe(422)
		const body = (await response.json()) as { error: { code: string; issues: unknown[] } }
		expect(body.error.code).toBe("VALIDATION")
		expect(body.error.issues.length).toBeGreaterThan(0)
	})

	test("malformed JSON yields BAD_REQUEST (400)", async () => {
		const response = await app(
			new Request("http://kwiva.test/posts", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: "{not json",
			}),
		)
		expect(response.status).toBe(400)
	})

	test("unmatched route is a 404 NOT_FOUND", async () => {
		const response = await app(new Request("http://kwiva.test/nope"))
		expect(response.status).toBe(404)
		expect((await response.json()) as object).toMatchObject({ error: { code: "NOT_FOUND" } })
	})

	test("path params and query are parsed into the context", async () => {
		const detail = await app(new Request("http://kwiva.test/posts/abc"))
		expect(await detail.json()).toEqual({ id: "abc" })

		const list = await app(new Request("http://kwiva.test/posts?q=hello"))
		expect(await list.json()).toEqual({ q: "hello" })
	})

	test("typed exceptions map through the taxonomy", async () => {
		const missing = await app(new Request("http://kwiva.test/posts/boom"))
		expect(missing.status).toBe(404)
		expect((await missing.json()) as object).toMatchObject({ error: { code: "NOT_FOUND", message: "post nope not found" } })

		const forbidden = await app(new Request("http://kwiva.test/posts/forbidden"))
		expect(forbidden.status).toBe(403)
		expect((await forbidden.json()) as object).toMatchObject({ error: { code: "FORBIDDEN" } })
	})

	test("set.status 204 produces an empty response", async () => {
		const response = await app(new Request("http://kwiva.test/posts/p1", { method: "DELETE" }))
		expect(response.status).toBe(204)
		expect(await response.text()).toBe("")
	})

	test("set.headers and x-request-id are applied", async () => {
		const response = await app(new Request("http://kwiva.test/posts/teapot"))
		expect(response.headers.get("x-cache")).toBe("miss")
		expect(response.headers.get("x-request-id")).toMatch(/^req_/)

		const echoed = await app(
			new Request("http://kwiva.test/posts/teapot", { headers: { "x-request-id": "req_custom" } }),
		)
		expect(echoed.headers.get("x-request-id")).toBe("req_custom")
	})

	test("every error response carries requestId", async () => {
		const response = await app(new Request("http://kwiva.test/nope"))
		const body = (await response.json()) as { error: { requestId?: string } }
		expect(body.error.requestId).toBeString()
	})
})
