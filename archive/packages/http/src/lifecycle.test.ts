// B011 — full lifecycle, guards, macros, state/decorate/resolve, onError/onStop.
// See docs/framework/foundation/04-framework-http.md and server/01-request-lifecycle.md.

import { describe, expect, test } from "bun:test"

import { compose } from "./compose.js"
import { defineController } from "./controller/define-controller.js"
import { defineMacro } from "./controller/macro.js"
import { error } from "./error.js"
import { defineMiddleware } from "./middleware/define-middleware.js"
import type { RequestContext } from "./context.js"

function get(app: ReturnType<typeof compose>, path: string, init?: RequestInit): Promise<Response> {
	return app(new Request(`http://kwiva.test${path}`, init))
}

describe("B011 lifecycle ordering", () => {
	test("runs every stage in the documented order", async () => {
		const events: string[] = []
		const mw = defineMiddleware("instrument", {
			onRequest: () => void events.push("onRequest"),
			onParse: () => void events.push("onParse"),
			onTransform: () => void events.push("onTransform"),
			onBeforeHandle: () => void events.push("mw:beforeHandle"),
			onAfterHandle: (_ctx, result) => {
				events.push("mw:afterHandle")
				return result
			},
			onResponse: (_ctx, response) => {
				events.push("onResponse")
				return response
			},
		})

		const ctrl = defineController("x", (c) => ({
			index: c.get(
				"/",
				() => {
					events.push("handler")
					return { ok: true }
				},
				{ beforeHandle: () => void events.push("guard") },
			),
		}))

		const app = compose({ controllers: [ctrl], middleware: [mw] })
		const res = await get(app, "/x")

		expect(res.status).toBe(200)
		expect(events).toEqual([
			"onRequest",
			"onParse",
			"onTransform",
			"mw:beforeHandle",
			"guard",
			"handler",
			"mw:afterHandle",
			"onResponse",
		])
	})

	test("middleware short-circuits when it returns a response", async () => {
		let reached = false
		const blocker = defineMiddleware("blocker", {
			onRequest: () => new Response("blocked", { status: 401 }),
		})
		const ctrl = defineController("x", (c) => ({
			index: c.get("/", () => {
				reached = true
				return { ok: true }
			}),
		}))
		const app = compose({ controllers: [ctrl], middleware: [blocker] })
		const res = await get(app, "/x")
		expect(res.status).toBe(401)
		expect(await res.text()).toBe("blocked")
		expect(reached).toBe(false)
	})

	test("onError maps a thrown error before the taxonomy", async () => {
		const ctrl = defineController("x", (c) => ({
			boom: c.get("/boom", () => {
				throw new Error("kaboom")
			}),
		}))
		const app = compose({
			controllers: [ctrl],
			onError: () => error("BAD_REQUEST", { message: "handled" }),
		})
		const res = await get(app, "/x/boom")
		expect(res.status).toBe(400)
		expect((await res.json()) as object).toMatchObject({ error: { code: "BAD_REQUEST", message: "handled" } })
	})

	test("onStop hooks run on stop()", async () => {
		const stopped: string[] = []
		const ctrl = defineController("x", (c) => ({ index: c.get("/", () => ({ ok: true })) }))
		const app = compose({
			controllers: [ctrl],
			onStop: [() => void stopped.push("a"), async () => void stopped.push("b")],
		})
		await app.stop()
		expect(stopped).toEqual(["a", "b"])
	})
})

describe("B011 guards", () => {
	test("nested guards accumulate and scope only their routes", async () => {
		const ctrl = defineController("x", (c) =>
			c.guard(
				{ beforeHandle: () => undefined },
				(g) => ({
					open: g.get("/open", () => ({ scoped: false })),
					nested: g.guard(
						{
							beforeHandle: (ctx) => {
								ctx.store.nested = true
							},
						},
						(gg) => ({
							inside: gg.get("/inside", (ctx) => ({ scoped: ctx.store.nested ?? false })),
						}),
					).inside,
				}),
			),
		)
		const app = compose({ controllers: [ctrl] })
		expect(await (await get(app, "/x/open")).json()).toEqual({ scoped: false })
		expect(await (await get(app, "/x/inside")).json()).toEqual({ scoped: true })
	})

	test("guard schemas validate scoped routes", async () => {
		const ctrl = defineController("g", (c) =>
			c.guard(
				{
					schemas: {
						query: {
							"~standard": {
								version: 1,
								vendor: "test",
								validate: (value: unknown) => {
									const q = value as Record<string, unknown>
									return q.token === "ok"
										? { value }
										: { issues: [{ message: "token required", path: ["token"] }] }
								},
							},
						},
					},
				},
				(g) => ({ secure: g.get("/secure", () => ({ ok: true })) }),
			),
		)
		const app = compose({ controllers: [ctrl] })
		expect((await get(app, "/g/secure")).status).toBe(422)
		expect((await get(app, "/g/secure?token=ok")).status).toBe(200)
	})
})

describe("B011 macros", () => {
	test("app-level macros expand onto route lifecycle", async () => {
		const auth = defineMacro("auth", (required: boolean, route) => {
			if (required) {
				route.beforeHandle.push((ctx) => {
					ctx.store.authenticated = true
				})
			}
		})
		const cached = defineMacro("cached", (seconds: number, route) => {
			route.afterHandle.push((_ctx, result) => ({ result, cached: seconds }))
		})

		const ctrl = defineController("m", (c) => ({
			secure: c.get("/secure", (ctx) => ({ authed: ctx.store.authenticated ?? false }), {
				auth: true,
				cached: 60,
			}),
			plain: c.get("/plain", () => ({ authed: false })),
		}))

		const app = compose({ controllers: [ctrl], macros: { auth, cached } })
		expect(await (await get(app, "/m/secure")).json()).toEqual({
			result: { authed: true },
			cached: 60,
		})
		expect(await (await get(app, "/m/plain")).json()).toEqual({ authed: false })
	})
})

describe("B011 state / decorate / resolve", () => {
	test("state is seeded, decorate is attached, resolve derives per request", async () => {
		const ctrl = defineController("ctx", (c) => ({
			index: c.get("/", (ctx) => ({
				client: (ctx as unknown as { client: string }).client,
				tenant: ctx.tenant,
				config: (ctx.state.config as { name: string }).name,
			})),
		}))
		const app = compose({
			controllers: [ctrl],
			state: { config: { name: "acme" } },
			decorate: { client: "singleton" },
			resolve: ({ headers }: RequestContext) => ({ tenant: headers["x-tenant"] ?? "none" }),
		})
		const res = await get(app, "/ctx", { headers: { "x-tenant": "t1" } })
		expect(await res.json()).toEqual({ client: "singleton", tenant: "t1", config: "acme" })
	})

	test("state is copied per request (no leakage)", async () => {
		const ctrl = defineController("ctx", (c) => ({
			mutate: c.get("/mutate", (ctx) => {
				ctx.state.count = ((ctx.state.count as number) ?? 0) + 1
				return { count: ctx.state.count }
			}),
		}))
		const app = compose({ controllers: [ctrl], state: { count: 0 } })
		expect(await (await get(app, "/ctx/mutate")).json()).toEqual({ count: 1 })
		expect(await (await get(app, "/ctx/mutate")).json()).toEqual({ count: 1 })
	})
})
