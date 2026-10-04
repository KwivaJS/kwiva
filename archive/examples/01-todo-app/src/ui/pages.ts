// Shared page manifest + router root. Both sides (SSR `createSsrHandler` and
// the client `src/main.tsx`) use the SAME manifest and `rootComponent` so the
// hydration tree matches the server output exactly.

import { createElement } from "react"
import { createQueryClient } from "@kwiva/react"
import { KwivaRoot } from "@kwiva/ui"

import homepage from "./pages/index.js"

/** Shared page manifest (server SSR + client hydration). */
export const pages = [{ path: "/", page: homepage }]

/** Document title (KwivaRoot). */
export const DOCUMENT_TITLE = "Todos — Kwiva"

/** Stylesheet public path (dev-served / emitted by `kwiva build`). */
export const STYLES_HREF = "/assets/client.css"

/** Client-bundle public path (dev-served / emitted by `kwiva build`). */
export const SCRIPT_SRC = "/assets/client.js"

/**
 * The router root component factory.
 *
 * @param queryClient - The client QueryClient (hydration carries the SSR cache).
 * @returns A root-route component rendering the full document + providers.
 */
export function rootComponent(queryClient?: ReturnType<typeof createQueryClient>) {
	return () =>
		createElement(KwivaRoot, {
			title: DOCUMENT_TITLE,
			stylesHref: STYLES_HREF,
			scriptSrc: SCRIPT_SRC,
			queryClient,
		})
}