/**
 * Bun runtime adapter (`@kwiva/http/adapter/bun`).
 *
 * `compose` already returns a web-standard `(Request) => Response` handler, so
 * `Bun.serve` accepts it directly. This module adds the WebSocket wiring:
 * pass the app's `WebSocketRegistry` and the returned `websocket` handlers
 * bind `open`/`message`/`close` to the matching route.
 *
 * @module
 */

import type { ComposedApp, FetchHandler } from "../compose.js"
import { createMessage, createPeer, runUpgrade, type WebSocketPeer, type WebSocketRegistry } from "../ws.js"

/** The pieces passed to `Bun.serve`. */
export interface BunAdapter {
	/** The fetch handler (pass to `Bun.serve({ fetch })`). */
	fetch: FetchHandler
	/** Bun websocket lifecycle handlers (pass to `Bun.serve({ websocket })`). */
	websocket?: {
		open(ws: BunServerWebSocket): void
		message(ws: BunServerWebSocket, message: string | Uint8Array | ArrayBuffer): void
		close(ws: BunServerWebSocket, code: number, reason: string): void
	}
}

/** Minimal structural view of Bun's `ServerWebSocket` we depend on. */
interface BunServerWebSocket {
	data: { routePath: string; context: Record<string, unknown>; namespace: string; peer?: WebSocketPeer }
	send(data: string | Uint8Array): void
	close(code?: number, reason?: string): void
}

/**
 * Build the Bun adapter for a composed app.
 *
 * @param app - The composed app.
 * @param options - The app's WebSocket registry (enables WS routes).
 * @returns Fetch + websocket handlers for `Bun.serve`.
 */
export function bunAdapter(app: ComposedApp, options: { websockets?: WebSocketRegistry } = {}): BunAdapter {
	const registry = options.websockets
	if (registry === undefined) return { fetch: app }

	const peers = new Map<string, WebSocketPeer>()
	return {
		fetch: app,
		websocket: {
			open(ws) {
				const route = registry.match(ws.data.routePath)
				if (route === undefined || route.handler.open === undefined) return
				const peer = createPeer({
					id: crypto.randomUUID(),
					namespace: ws.data.namespace,
					request: new Request("http://localhost/"),
					context: ws.data.context,
					onSend: (data) => ws.send(data),
					onClose: (code, reason) => ws.close(code, reason),
				})
				ws.data.peer = peer
				peers.set(peer.id, peer)
				void route.handler.open(peer)
			},
			message(ws, message) {
				const peer = ws.data.peer
				if (peer === undefined) return
				const route = registry.match(ws.data.routePath)
				if (route?.handler.message === undefined) return
				void route.handler.message(peer, createMessage(message))
			},
			close(ws, code, reason) {
				const peer = ws.data.peer
				if (peer === undefined) return
				peers.delete(peer.id)
				const route = registry.match(ws.data.routePath)
				void route?.handler.close?.(peer, { code, reason })
			},
		},
	}
}

export { runUpgrade }
