// Deep-customization tests: negotiation, validation of headers/cookies,
// streaming, CORS, rate limiting, caching/ETag, OpenAPI, model binding, and
// WebSocket upgrade handling. See foundation/04-framework-http.md.

import { describe, expect, test } from "bun:test"
import type { StandardSchema } from "@kwiva/schema"

import { compose } from "./compose.js"
import { MemoryCache } from "./cache.js"
import { defineController } from "./controller/define-controller.js"
import { modelBinding } from "./resource.js"
import { encodeSseMessage, ndjson, sse, stream } from "./stream.js"
import { buildOpenApiDocument, modelToJsonSchema, toOpenApiPath } from "./openapi.js"
import { runUpgrade, WebSocketRegistry } from "./ws.js"

function get(app: ReturnType<typeof compose>, path: string, init?: RequestInit): Promise<Response> {
	return app(new Request(`http://local${path}`, init))
}

describe("request validation (headers/cookies)", () => {
	test("headers + cookies schemas run before the handler", async () => {
		const schema = {
			"~standard": {
				version: 1 as const,
				vendor: "test",
				validate: (value: unknown) => {
					const record = value as Record<string, unknown>
					return record.token === "ok" ? { value } : { issues: [{ message: "bad token", path: ["token"] }] }
				},
			},
		}
		const ctrl = defineController("h", (c) => ({
			index: c.get("/", () => ({ ok: true }), { headers: schema as unknown as StandardSchema }),
		}))
		const app = compose({ controllers: [ctrl] })
		expect((await get(app, "/h", { headers: { token: "ok" } })).status).toBe(200)
		expect((await get(app, "/h", { headers: { token: "no" } })).status).toBe(422)
	})
})

describe("content negotiation", () => {
	test("Accept mismatch yields 406 with Vary", async () => {
		const ctrl = defineController("n", (c) => ({
			index: c.get("/", () => ({ ok: true }), { produces: ["application/json"] }),
		}))
		const app = compose({ controllers: [ctrl] })
		const ok = await get(app, "/n", { headers: { accept: "application/json" } })
		expect(ok.status).toBe(200)
		const notAcceptable = await get(app, "/n", { headers: { accept: "text/csv" } })
		expect(notAcceptable.status).toBe(406)
		expect(notAcceptable.headers.get("vary")).toBe("Accept")
	})

	test("urlencoded bodies parse to a record", async () => {
		const ctrl = defineController("f", (c) => ({
			index: c.post("/", (ctx) => ctx.body as object),
		}))
		const app = compose({ controllers: [ctrl] })
		const response = await app(
			new Request("http://local/f", {
				method: "POST",
				headers: { "content-type": "application/x-www-form-urlencoded" },
				body: "a=1&b=two",
			}),
		)
		expect(await response.json()).toEqual({ a: "1", b: "two" })
	})
})

describe("streaming", () => {
	test("sse encodes structured messages", () => {
		expect(encodeSseMessage({ id: "1", event: "update", data: { x: 1 } })).toBe(
			'id: 1\nevent: update\ndata: {"x":1}\n\n',
		)
		expect(encodeSseMessage("hello")).toBe("data: hello\n\n")
	})

	test("sse response streams events", async () => {
		const response = sse((async function* () {
			yield { event: "tick", data: 1 }
			yield { event: "tick", data: 2 }
		})())
		expect(response.headers.get("content-type")).toContain("text/event-stream")
		const text = await response.text()
		expect(text).toContain('event: tick\ndata: 1')
	})

	test("stream + ndjson adapt async iterables", async () => {
		const response = ndjson((async function* () {
			yield { n: 1 }
			yield { n: 2 }
		})())
		expect(response.headers.get("content-type")).toContain("application/x-ndjson")
		expect(await response.text()).toBe('{"n":1}\n{"n":2}\n')
		expect(await stream(["a", "b"]).text()).toBe("ab")
	})
})

describe("CORS + rate limiting", () => {
	test("preflight + simple request headers", async () => {
		const ctrl = defineController("c", (c) => ({
			index: c.get("/", () => ({ ok: true }), { cors: { origin: ["https://app.test"], credentials: true } }),
		}))
		const app = compose({ controllers: [ctrl] })
		const preflight = await get(app, "/c", {
			method: "OPTIONS",
			headers: { origin: "https://app.test", "access-control-request-method": "GET" },
		})
		expect(preflight.status).toBe(204)
		expect(preflight.headers.get("access-control-allow-origin")).toBe("https://app.test")
		const simple = await get(app, "/c", { headers: { origin: "https://app.test" } })
		expect(simple.headers.get("access-control-allow-credentials")).toBe("true")
	})

	test("rate limit returns 429 with headers", async () => {
		const ctrl = defineController("r", (c) => ({
			index: c.get("/", () => ({ ok: true }), { rateLimit: { max: 1, per: 60 } }),
		}))
		const app = compose({ controllers: [ctrl] })
		expect((await get(app, "/r")).status).toBe(200)
		const limited = await get(app, "/r")
		expect(limited.status).toBe(429)
		expect(limited.headers.get("retry-after")).not.toBeNull()
	})
})

describe("caching + conditional requests", () => {
	test("cache rule serves HIT with X-Cache", async () => {
		let calls = 0
		const ctrl = defineController("k", (c) => ({
			index: c.get("/", () => {
				calls += 1
				return { n: calls }
			}, { cache: { maxAge: 60 } }),
		}))
		const app = compose({ controllers: [ctrl], cacheStore: new MemoryCache() })
		expect(await (await get(app, "/k")).json()).toEqual({ n: 1 })
		const hit = await get(app, "/k")
		expect(await hit.json()).toEqual({ n: 1 })
		expect(hit.headers.get("x-cache")).toBe("HIT")
	})

	test("ETag enables 304 on If-None-Match", async () => {
		const ctrl = defineController("e", (c) => ({ index: c.get("/", () => ({ ok: true })) }))
		const app = compose({ controllers: [ctrl] })
		const first = await get(app, "/e")
		const etag = first.headers.get("etag")
		expect(etag).not.toBeNull()
		const second = await get(app, "/e", { headers: { "if-none-match": etag! } })
		expect(second.status).toBe(304)
	})
})

describe("OpenAPI", () => {
	test("document builder maps routes + models", () => {
		const doc = buildOpenApiDocument({
			routes: [
				{ method: "GET", path: "/posts/:id", tags: ["posts"], schemas: {}, summary: "get" },
				{ method: "POST", path: "/posts", tags: ["posts"], schemas: { body: {} as never } },
			],
			models: [
				{
					irVersion: 1,
					name: "posts",
					fields: [
						{ name: "id", kind: "uuid", optional: false, hasDefault: false, unique: false, indexed: false, primaryKey: true, autoincrement: false, hasValidation: false },
						{ name: "title", kind: "string", optional: false, hasDefault: false, unique: false, indexed: false, primaryKey: false, autoincrement: false, hasValidation: false },
					],
					relations: [],
					options: { timestamps: false, softDelete: false, audit: false, routes: true, uniques: [], indexes: [], hasHooks: false, computed: [], hidden: [], visible: [], appends: [] },
				},
			],
		})
		expect(doc.openapi).toBe("3.1.0")
		expect(toOpenApiPath("/posts/:id")).toBe("/posts/{id}")
		const paths = doc.paths as Record<string, Record<string, unknown>>
		expect(Object.keys(paths)).toContain("/posts/{id}")
		const components = doc.components as { schemas: Record<string, unknown> }
		expect(components.schemas.posts).toBeDefined()
		expect(modelToJsonSchema).toBeFunction()
	})

	test("compose mounts /openapi.json and a UI", async () => {
		const ctrl = defineController("api", (c) => ({ index: c.get("/", () => ({ ok: true })) }))
		const app = compose({ controllers: [ctrl], openapi: { ui: "scalar", models: [] } })
		const spec = await get(app, "/openapi.json")
		expect(spec.status).toBe(200)
		expect(((await spec.json()) as { openapi: string }).openapi).toBe("3.1.0")
		const ui = await get(app, "/scalar")
		expect(ui.headers.get("content-type")).toContain("text/html")
	})
})

describe("model binding", () => {
	test("loads a row into the context", async () => {
		const model = {
			name: "posts",
			findOrFail: async (id: unknown) => ({ id, title: "Bound" }),
		}
		const ctrl = defineController("b", (c) => ({
			show: c.get("/:id", (ctx) => (ctx as unknown as { posts: { title: string } }).posts, {
				beforeHandle: modelBinding(model, { asResource: true }),
			}),
		}))
		const app = compose({ controllers: [ctrl] })
		const response = await get(app, "/b/42")
		expect(await response.json()).toEqual({ id: "42", title: "Bound" })
	})
})

describe("WebSockets", () => {
	test("registry matches routes and runUpgrade can reject", async () => {
		const registry = new WebSocketRegistry()
		registry.add({
			path: "/chat",
			handler: {
				upgrade: (request) => {
					const token = new URL(request.url).searchParams.get("token")
					if (token !== "ok") throw new Response("Unauthorized", { status: 401 })
					return { context: { userId: "u1" }, namespace: "room:1" }
				},
			},
		})
		expect(registry.match("/chat")).toBeDefined()
		const rejected = await runUpgrade(registry.match("/chat")!, new Request("http://local/chat"))
		expect(rejected).toBeInstanceOf(Response)
		const accepted = await runUpgrade(registry.match("/chat")!, new Request("http://local/chat?token=ok"))
		expect((accepted as { namespace: string }).namespace).toBe("room:1")
		expect((accepted as { context: Record<string, unknown> }).context).toEqual({ userId: "u1" })
	})

	test("c.ws registers a kind:ws route", () => {
		const ctrl = defineController("ws", (c) => ({
			feed: c.ws("/feed", { open() {} }),
		}))
		expect(ctrl.routes[0]!.entry.kind).toBe("ws")
		expect(ctrl.routes[0]!.ws).toBeDefined()
	})
})
