// Bun transport adapter for WebSocket routes — `crossws` is the hidden engine
// (ADR-0016). Bridges our `WebSocketRoute`/`WebSocketPeer` surface onto
// crossws's Bun adapter, so `c.ws(...)` routes actually serve upgrades.
// See docs/framework/foundation/04-framework-http.md and data/04-realtime.md.

import type { Peer } from "crossws"
import bunAdapter from "crossws/adapters/bun"

import { createMessage, runUpgrade, WebSocketRegistry, type WebSocketPeer, type WebSocketRoute } from "./ws.js"

/** The Bun adapter surface used by `boot`/`Bun.serve`. */
export interface BunWebSocketAdapter {
	/** The `Bun.serve({ websocket })` handler. */
	websocket: ReturnType<typeof bunAdapter>["websocket"]
	/** Attempt an upgrade for `request` (returns `undefined` when not an upgrade). */
	handleUpgrade(request: Request, server: unknown): Promise<Response | undefined>
	/** Close every peer + tear down the adapter. */
	close(): Promise<void>
}

/** Wrap a crossws peer in the framework's `WebSocketPeer` surface. */
function toWebSocketPeer(
	crosswsPeer: Peer,
	request: Request,
	namespace: string,
	context: Record<string, unknown>,
): WebSocketPeer {
	const topics = new Set<string>()
	return {
		id: crosswsPeer.id,
		namespace,
		context,
		request,
		get topics() {
			return topics
		},
		send(data) {
			crosswsPeer.send(typeof data === "string" || data instanceof Uint8Array ? data : JSON.stringify(data))
		},
		subscribe(topic) {
			topics.add(topic)
			crosswsPeer.subscribe(topic)
		},
		unsubscribe(topic) {
			topics.delete(topic)
			crosswsPeer.unsubscribe(topic)
		},
		publish(topic, data) {
			crosswsPeer.publish(topic, data as string | Uint8Array)
		},
		close(code, reason) {
			crosswsPeer.close(code, reason)
		},
	}
}

/**
 * Build a Bun WebSocket adapter for a set of declared WebSocket routes.
 *
 * @param routes - The `c.ws(...)` routes (from `composed.webSockets`).
 * @returns A `BunWebSocketAdapter`.
 */
export function createBunWebSocketAdapter(routes: readonly WebSocketRoute[]): BunWebSocketAdapter {
	const registry = new WebSocketRegistry()
	for (const route of routes) registry.add(route)

	const peers = new Map<string, { route: WebSocketRoute; peer: WebSocketPeer }>()

	const adapter = bunAdapter({
		hooks: {
			async upgrade(request) {
				const route = registry.match(new URL(request.url).pathname)
				// boot only delegates upgrade requests that match a route, so this
				// is defensive: reject so crossws does not blindly accept.
				if (route === undefined) return new Response("not found", { status: 404 })
				const result = await runUpgrade(route, request)
				if (result instanceof Response) return result
				return {
					...(result.headers !== undefined ? { headers: result.headers } : {}),
					...(result.protocol !== undefined ? { protocol: result.protocol } : {}),
					...(result.namespace !== undefined ? { namespace: result.namespace } : {}),
					...(result.context !== undefined ? { context: result.context } : {}),
				}
			},
			open(peer) {
				const route = registry.match(new URL(peer.request.url).pathname)
				if (route === undefined) return
				const namespace =
					(peer as unknown as { namespace?: string }).namespace ?? new URL(peer.request.url).pathname
				const wsPeer = toWebSocketPeer(peer, peer.request, namespace, peer.context as Record<string, unknown>)
				peers.set(peer.id, { route, peer: wsPeer })
				return route.handler.open?.(wsPeer)
			},
			message(peer, message) {
				const entry = peers.get(peer.id)
				if (entry?.route.handler.message === undefined) return
				return entry.route.handler.message(entry.peer, createMessage(message.uint8Array()))
			},
			close(peer, details) {
				const entry = peers.get(peer.id)
				peers.delete(peer.id)
				return entry?.route.handler.close?.(entry.peer, details)
			},
			error(peer, error) {
				const entry = peers.get(peer.id)
				return entry?.route.handler.error?.(entry.peer, error)
			},
		},
	})

	return {
		websocket: adapter.websocket,
		handleUpgrade: (request, server) =>
			adapter.handleUpgrade(request, server as Parameters<typeof adapter.handleUpgrade>[1]),
		close: () => adapter.close(),
	}
}
