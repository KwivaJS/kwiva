// Wave 0 — @kwiva/http regression: cache must run the handler once (and skip it
// on HIT); CORS preflight must match parameterized routes.

import { describe, expect, test } from "bun:test"

import { MemoryCache } from "./cache.js"
import { compose } from "./compose.js"
import { defineController } from "./controller/define-controller.js"

describe("Wave 0 http fixes", () => {
	test("cache runs the handler once and skips it on HIT", async () => {
		let calls = 0
		const ctrl = defineController("w0cache", (c) => ({
			index: c.get(
				"/",
				() => {
					calls += 1
					return { n: calls }
				},
				{ cache: { maxAge: 60 } },
			),
		}))
		const app = compose({ controllers: [ctrl], cacheStore: new MemoryCache() })

		const first = await app(new Request("http://x/w0cache"))
		expect(await first.json()).toEqual({ n: 1 })
		const hit = await app(new Request("http://x/w0cache"))
		expect(await hit.json()).toEqual({ n: 1 })
		expect(hit.headers.get("x-cache")).toBe("HIT")
		// The handler must have run exactly once across both requests.
		expect(calls).toBe(1)
	})

	test("CORS preflight matches a parameterized route", async () => {
		const ctrl = defineController("w0items", (c) => ({
			get: c.get("/:id", () => ({ ok: true }), { cors: { origin: ["https://app.test"] } }),
		}))
		const app = compose({ controllers: [ctrl] })
		const res = await app(
			new Request("http://x/w0items/42", {
				method: "OPTIONS",
				headers: { origin: "https://app.test", "access-control-request-method": "GET" },
			}),
		)
		expect(res.status).toBe(204)
		expect(res.headers.get("access-control-allow-origin")).toBe("https://app.test")
	})

	test("mounts an ssr handler as a catch-all that yields to API routes", async () => {
		const ctrl = defineController("w0api", (c) => ({ list: c.get("/", () => ({ ok: true })) }))
		const ssr = async (request: Request) =>
			new Response(`<h1>page ${new URL(request.url).pathname}</h1>`, {
				headers: { "content-type": "text/html" },
			})
		const app = compose({ controllers: [ctrl], ssr })

		const page = await app(new Request("http://x/about"))
		expect(page.headers.get("content-type")).toContain("text/html")
		expect(await page.text()).toContain("page /about")

		const api = await app(new Request("http://x/w0api"))
		expect(await api.json()).toEqual({ ok: true })

		expect((await app(new Request("http://x/about", { method: "POST" }))).status).toBe(404)
		// The SSR catch-all must not serve the API prefix.
		expect((await app(new Request("http://x/api/nope"))).status).toBe(404)
	})
})
