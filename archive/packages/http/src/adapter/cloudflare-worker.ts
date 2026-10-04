/**
 * Cloudflare Workers adapter (`@kwiva/http/adapter/cloudflare-worker`).
 *
 * Wraps a composed app into a module-worker export shape with `fetch` and an
 * optional `scheduled` passthrough.
 *
 * @module
 */

import type { ComposedApp } from "../compose.js"

/** The Cloudflare module-worker export shape. */
export interface CloudflareWorkerHandler {
	fetch(request: Request, env?: unknown, ctx?: { waitUntil(promise: Promise<unknown>): void }): Promise<Response>
	scheduled?(event: unknown, env?: unknown, ctx?: unknown): void | Promise<void>
}

/**
 * Wrap a composed app as a Cloudflare Worker module.
 *
 * @param app - The composed app.
 * @param options - Optional `scheduled` handler passthrough.
 * @returns The worker export object (`export default worker`).
 */
export function toCloudflareWorker(
	app: ComposedApp,
	options: { scheduled?: CloudflareWorkerHandler["scheduled"] } = {},
): CloudflareWorkerHandler {
	const worker: CloudflareWorkerHandler = {
		fetch: (request) => app(request),
	}
	if (options.scheduled !== undefined) worker.scheduled = options.scheduled
	return worker
}
