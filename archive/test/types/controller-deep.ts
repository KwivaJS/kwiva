// Type-level test: the deep `defineController` surface (verbs, ws, schemas,
// cache/cors/rate-limit rules, OpenAPI metadata). Typechecked by
// `bun run test:types`, not executed.
import { expectTypeOf, test } from "bun:test"

import {
	defineController,
	defineWebSocket,
	type Controller,
	type RouteDefinition,
	type RouteOptions,
	type WebSocketHandler,
} from "@kwiva/http"

const wsHandler = defineWebSocket({
	upgrade: (request) => ({ context: { url: request.url } }),
	open(peer) {
		peer.send("hi")
		peer.subscribe("room")
	},
	message(peer, message) {
		const text = message.text()
		peer.publish("room", { text })
	},
})

test("controllers return RouteDefinition for every verb", () => {
	const controller: Controller = defineController("posts", (c) => ({
		get: c.get("/", () => ({})),
		post: c.post("/", () => ({})),
		put: c.put("/:id", () => ({})),
		patch: c.patch("/:id", () => ({})),
		del: c.delete("/:id", () => ({})),
		head: c.head("/", () => ({})),
		opts: c.options("/", () => ({})),
		any: c.all("/any", () => ({})),
		explicit: c.method("PUT", "/x", () => ({})),
		feed: c.ws("/feed", wsHandler),
	}))
	expectTypeOf(controller.routes).toEqualTypeOf<RouteDefinition[]>()
})

test("route options accept deep customization metadata", () => {
	const options: RouteOptions = {
		summary: "list",
		description: "List posts",
		operationId: "posts.list",
		deprecated: false,
		produces: ["application/json"],
		cache: { maxAge: 60, swr: true },
		cors: { origin: ["https://app.test"], credentials: true },
		rateLimit: { max: 100, per: 60 },
		response: {},
	}
	void options
})

test("websocket handler shape is preserved", () => {
	expectTypeOf(wsHandler).toMatchTypeOf<WebSocketHandler>()
})
