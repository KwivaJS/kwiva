// WebSocket routes — `c.ws(path, handler)` produces a route of kind `"ws"`.
// The lifecycle mirrors Nitro/CrossWS (`upgrade → open → message → close`),
// but the transport is owned: a `WebSocketPeer` abstraction that a runtime
// adapter (Bun.serve, Cloudflare Durable Objects, …) can bind to.
//
// See docs/framework/foundation/04-framework-http.md and data/04-realtime.md.

/**
 * An incoming WebSocket message.
 *
 * @see WebSocketHandler.message
 */
export interface WebSocketMessage {
	/** The message as a UTF-8 string. */
	text(): string
	/** The message parsed as JSON. */
	json<T = unknown>(): T
	/** The message as a byte array. */
	uint8Array(): Uint8Array
}

/**
 * A connected WebSocket peer.
 *
 * @see WebSocketHandler.open
 */
export interface WebSocketPeer {
	/** Unique peer id. */
	readonly id: string
	/** Pub/sub namespace (defaults to the request pathname). */
	readonly namespace: string
	/** Context attached during `upgrade`. */
	readonly context: Record<string, unknown>
	/** The original upgrade request. */
	readonly request: Request
	/** Topics this peer is currently subscribed to. */
	readonly topics: ReadonlySet<string>
	/** Send a string, object (JSON), or bytes. */
	send(data: string | Record<string, unknown> | Uint8Array): void
	/** Subscribe to a topic. */
	subscribe(topic: string): void
	/** Unsubscribe from a topic. */
	unsubscribe(topic: string): void
	/** Broadcast to other subscribers of a topic in this namespace. */
	publish(topic: string, data: unknown): void
	/** Gracefully close the connection. */
	close(code?: number, reason?: string): void
}

/**
 * The result of a successful `upgrade`.
 *
 * @see WebSocketHandler.upgrade
 */
export interface WebSocketUpgradeResult {
	/** Extra response headers for the upgrade response. */
	headers?: HeadersInit
	/** Selected subprotocol (must be one the client offered). */
	protocol?: string
	/** Override the pub/sub namespace. */
	namespace?: string
	/** Data attached to `peer.context`. */
	context?: Record<string, unknown>
}

/**
 * A WebSocket route handler.
 *
 * @see defineWebSocket
 */
export interface WebSocketHandler {
	/** Authenticate/authorize and attach context. Throw a `Response` to reject. */
	upgrade?(request: Request): WebSocketUpgradeResult | void | Promise<WebSocketUpgradeResult | void>
	/** Fired when the connection is established. */
	open?(peer: WebSocketPeer): void | Promise<void>
	/** Fired for each inbound message. */
	message?(peer: WebSocketPeer, message: WebSocketMessage): void | Promise<void>
	/** Fired when the connection closes. */
	close?(peer: WebSocketPeer, details: { code?: number; reason?: string }): void | Promise<void>
	/** Fired on connection error. */
	error?(peer: WebSocketPeer, error: unknown): void | Promise<void>
}

/** A compiled WebSocket route. */
export interface WebSocketRoute {
	/** Full path (including controller prefix). */
	readonly path: string
	/** The route handler. */
	readonly handler: WebSocketHandler
	/** Optional permission namespace. */
	readonly permission?: string | false
}

/**
 * Identity helper for a typed WebSocket handler.
 *
 * @param handler - The lifecycle handler.
 * @returns The same handler, typed.
 */
export function defineWebSocket(handler: WebSocketHandler): WebSocketHandler {
	return handler
}

/**
 * A registry of WebSocket routes, consulted by the runtime adapter during an
 * HTTP `Upgrade`.
 *
 * @see WebSocketRoute
 */
export class WebSocketRegistry {
	private readonly routes: WebSocketRoute[] = []

	/** Register a WebSocket route. */
	add(route: WebSocketRoute): void {
		this.routes.push(route)
	}

	/** All registered routes. */
	list(): readonly WebSocketRoute[] {
		return this.routes
	}

	/** Find the route whose path matches exactly. */
	match(path: string): WebSocketRoute | undefined {
		return this.routes.find((route) => route.path === path)
	}
}

/**
 * Run a route's `upgrade` hook for an incoming request.
 *
 * @param route - The matched WebSocket route.
 * @param request - The upgrade request.
 * @returns The upgrade result, or a `Response` to reject the connection.
 */
export async function runUpgrade(
	route: WebSocketRoute,
	request: Request,
): Promise<WebSocketUpgradeResult | Response> {
	if (route.handler.upgrade === undefined) {
		return { namespace: new URL(request.url).pathname }
	}
	try {
		const result = await route.handler.upgrade(request)
		const namespace = result?.namespace ?? new URL(request.url).pathname
		return { ...(result ?? {}), namespace }
	} catch (thrown) {
		if (thrown instanceof Response) return thrown
		throw thrown
	}
}

/**
 * Create a minimal in-memory `WebSocketPeer` for tests / adapters.
 *
 * The `send` callback receives already-serialized frames.
 *
 * @param options - Peer identity + wiring.
 * @returns A `WebSocketPeer`.
 */
export function createPeer(options: {
	id: string
	namespace: string
	request: Request
	context?: Record<string, unknown>
	onSend?: (data: string | Uint8Array) => void
	onPublish?: (topic: string, data: unknown) => void
	onClose?: (code?: number, reason?: string) => void
}): WebSocketPeer {
	const topics = new Set<string>()
	return {
		id: options.id,
		namespace: options.namespace,
		context: options.context ?? {},
		request: options.request,
		get topics() {
			return topics
		},
		send(data) {
			const out = typeof data === "string" || data instanceof Uint8Array ? data : JSON.stringify(data)
			options.onSend?.(out)
		},
		subscribe(topic) {
			topics.add(topic)
		},
		unsubscribe(topic) {
			topics.delete(topic)
		},
		publish(topic, data) {
			options.onPublish?.(topic, data)
		},
		close(code, reason) {
			options.onClose?.(code, reason)
		},
	}
}

/** Create a `WebSocketMessage` from raw bytes (adapter helper). */
export function createMessage(data: string | ArrayBuffer | Uint8Array): WebSocketMessage {
	const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data)
	return {
		text: () => new TextDecoder().decode(bytes),
		json: <T = unknown>() => JSON.parse(new TextDecoder().decode(bytes)) as T,
		uint8Array: () => bytes,
	}
}
