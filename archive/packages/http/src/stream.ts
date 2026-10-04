// Streaming responses — Server-Sent Events, NDJSON, and async-iterable bodies.
// The web-standard `Response` body is a `ReadableStream`, so these helpers just
// adapt arbitrary producers into that shape.
//
// See docs/framework/server/02-server-capabilities.md and data/04-realtime.md.

/**
 * A structured Server-Sent Event.
 *
 * @see sse
 */
export interface SseMessage {
	/** Event id (`id:` field) — used by clients for `Last-Event-ID` resume. */
	id?: string
	/** Named event type (`event:` field). */
	event?: string
	/** Payload; objects are JSON-serialized. */
	data?: unknown
	/** Reconnect delay hint in milliseconds (`retry:` field). */
	retry?: number
	/** A comment line (`: ...`) — useful for heartbeats. */
	comment?: string
}

/**
 * The per-connection SSE controller handed to `sse`'s producer callback.
 *
 * @see sse
 */
export interface SseController {
	/** Push one event to the client. */
	push(message: SseMessage | string): void
	/** Close the stream and run registered close callbacks. */
	close(): void
	/** Register a callback fired when the client disconnects. */
	onClosed(callback: () => void): void
	/** Whether the client has disconnected. */
	readonly closed: boolean
}

/** Serialize one SSE message to its wire format. */
export function encodeSseMessage(message: SseMessage | string): string {
	if (typeof message === "string") return `data: ${message}\n\n`
	let out = ""
	if (message.comment !== undefined) out += `: ${message.comment}\n`
	if (message.id !== undefined) out += `id: ${message.id}\n`
	if (message.event !== undefined) out += `event: ${message.event}\n`
	if (message.retry !== undefined) out += `retry: ${message.retry}\n`
	if (message.data !== undefined) {
		const data = typeof message.data === "string" ? message.data : JSON.stringify(message.data)
		for (const line of data.split("\n")) out += `data: ${line}\n`
	}
	return `${out}\n`
}

/** Standard SSE response headers. */
function sseHeaders(init: ResponseInit | undefined): Headers {
	const headers = new Headers(init?.headers)
	headers.set("content-type", "text/event-stream; charset=utf-8")
	headers.set("cache-control", "no-cache, no-transform")
	headers.set("connection", "keep-alive")
	headers.set("x-accel-buffering", "no")
	return headers
}

/**
 * Create a Server-Sent Events response.
 *
 * The producer may be an async iterable of messages, or a callback receiving
 * an `SseController` (for interval-style producers).
 *
 * @param producer - The message source.
 * @param init - Optional response init (status/headers).
 * @returns A streaming `Response` with `text/event-stream`.
 */
export function sse(
	producer: AsyncIterable<SseMessage | string> | ((controller: SseController) => void | Promise<void>),
	init?: ResponseInit,
): Response {
	const encoder = new TextEncoder()
	let closed = false
	const closeCallbacks: Array<() => void> = []
	const signal = init?.headers instanceof Headers ? undefined : undefined
	void signal

	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (message: SseMessage | string): void => {
				if (closed) return
				controller.enqueue(encoder.encode(encodeSseMessage(message)))
			}
			const close = (): void => {
				if (closed) return
				closed = true
				for (const callback of closeCallbacks) callback()
				try {
					controller.close()
				} catch {
					// already closed
				}
			}
			if (typeof producer === "function") {
				const api: SseController = {
					push: send,
					close,
					onClosed: (callback) => closeCallbacks.push(callback),
					get closed() {
						return closed
					},
				}
				try {
					await producer(api)
				} finally {
					close()
				}
				return
			}
			try {
				for await (const message of producer) send(message)
			} finally {
				close()
			}
		},
		cancel() {
			closed = true
			for (const callback of closeCallbacks) callback()
		},
	})

	return new Response(stream, { ...init, headers: sseHeaders(init) })
}

/**
 * Stream an async iterable (or `ReadableStream`) as a chunked response.
 *
 * - strings are UTF-8 encoded;
 * - `Uint8Array`s are passed through;
 * - other values are JSON-serialized with a trailing newline (NDJSON).
 *
 * @param source - The body source.
 * @param init - Optional response init.
 * @returns A streaming `Response`.
 */
export function stream(
	source: AsyncIterable<unknown> | Iterable<unknown> | ReadableStream<Uint8Array>,
	init?: ResponseInit,
): Response {
	if (source instanceof ReadableStream) return new Response(source, init)
	const encoder = new TextEncoder()
	const iterator = (Symbol.asyncIterator in source
		? (source as AsyncIterable<unknown>)[Symbol.asyncIterator]()
		: (source as Iterable<unknown>)[Symbol.iterator]()) as AsyncIterator<unknown>
	const readable = new ReadableStream<Uint8Array>({
		async pull(controller) {
			const next = await iterator.next()
			if (next.done === true) {
				controller.close()
				return
			}
			const value = next.value
			if (value instanceof Uint8Array) controller.enqueue(value)
			else if (typeof value === "string") controller.enqueue(encoder.encode(value))
			else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`))
		},
	})
	return new Response(readable, init)
}

/**
 * Stream values as newline-delimited JSON (`application/x-ndjson`).
 *
 * @param source - The body source.
 * @param init - Optional response init.
 */
export function ndjson(source: AsyncIterable<unknown> | Iterable<unknown>, init?: ResponseInit): Response {
	const headers = new Headers(init?.headers)
	headers.set("content-type", "application/x-ndjson; charset=utf-8")
	return stream(source, { ...init, headers })
}
