// Wave 0 — `c.ws(...)` routes served end-to-end through the crossws engine
// wired into `boot`/`Bun.serve`.

import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { defineApp } from "./define-app.js"
import { defineController } from "./controller/define-controller.js"

describe("Wave 0 websockets", () => {
	test("serves a c.ws route over a real Bun WebSocket", async () => {
		const ctrl = defineController("wsx", (c) => ({
			feed: c.ws("/feed", {
				open(peer) {
					peer.send({ hello: true })
				},
				message(peer, message) {
					peer.send({ echo: message.text() })
				},
			}),
		}))
		const cwd = await mkdtemp(join(tmpdir(), "kwiva-ws-"))
		const app = defineApp({ controllers: [ctrl], models: [] })
		const booted = await app.boot({ cwd, listen: true, port: 0 })

		try {
			const messages: string[] = []
			await new Promise<void>((resolve, reject) => {
				const ws = new WebSocket(`ws://localhost:${booted.port}/wsx/feed`)
				const timer = setTimeout(() => {
					try {
						ws.close()
					} catch {
						// ignore
					}
					reject(new Error("websocket timeout"))
				}, 5000)
				ws.addEventListener("message", (event) => {
					messages.push(typeof event.data === "string" ? event.data : "[binary]")
					if (messages.length === 1) ws.send("ping")
					if (messages.length === 2) {
						clearTimeout(timer)
						ws.close()
						resolve()
					}
				})
				ws.addEventListener("error", (event) => {
					clearTimeout(timer)
					reject(event)
				})
			})

			expect(messages).toHaveLength(2)
			expect(messages[0]).toContain("hello")
			expect(messages[1]).toContain("ping")
		} finally {
			await booted.stop()
		}
	}, 15000)
})
