/**
 * Web-standard adapter (`@kwiva/http/adapter/web-standard`).
 *
 * `compose` already produces a `(Request) => Response` handler, so this is the
 * identity surface every web-standard runtime (Deno, Node 18+, Bun) accepts.
 *
 * @module
 */

import type { ComposedApp, FetchHandler } from "../compose.js"

/** The web-standard handler shape. */
export type WebStandardHandler = FetchHandler

/**
 * Return the app's fetch handler for any web-standard runtime.
 *
 * @param app - The composed app.
 * @returns The `(Request) => Response` handler.
 */
export function toWebStandard(app: ComposedApp): WebStandardHandler {
	return app
}
