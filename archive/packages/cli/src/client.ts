// Client bundle + asset serving — the browser entry (`src/main.tsx`) is bundled
// with Bun's bundler (browser target), extracting CSS (Mantine + Public Sans).
// Dev serves the assets in-process; `kwiva build` writes them to `.output/public`.

import { existsSync } from "node:fs"
import { join } from "node:path"

/** The built client assets (in-memory text). */
export interface ClientAssets {
	/** Bundled JavaScript. */
	js: string
	/** Extracted CSS. */
	css: string
}

/** Candidate client entry paths (first match wins). */
const CLIENT_ENTRIES = ["src/main.tsx", "src/main.ts", "src/ui/main.tsx", "src/ui/main.ts"]

/**
 * Locate the app's client entry.
 *
 * @param cwd - The project root.
 * @returns The absolute entry path, or `undefined`.
 */
export function findClientEntry(cwd: string): string | undefined {
	for (const relative of CLIENT_ENTRIES) {
		const candidate = join(cwd, relative)
		if (existsSync(candidate)) return candidate
	}
	return undefined
}

/**
 * Bundle the client entry (JS + CSS) for the browser.
 *
 * @param cwd - The project root.
 * @param options - Minify toggle.
 * @returns The assets, or `null` when no client entry exists.
 */
export async function buildClient(cwd: string, options: { minify?: boolean } = {}): Promise<ClientAssets | null> {
	const entry = findClientEntry(cwd)
	if (entry === undefined) return null
	const result = await Bun.build({
		entrypoints: [entry],
		target: "browser",
		minify: options.minify ?? false,
		sourcemap: "none",
	})
	if (!result.success) {
		throw new Error(`client bundle failed:\n${result.logs.map((log) => log.message).join("\n")}`)
	}
	let js = ""
	let css = ""
	for (const output of result.outputs) {
		const text = await output.text()
		if (output.path.endsWith(".css")) css += text
		else if (output.path.endsWith(".js")) js += text
	}
	return { js, css }
}

/** The public path for the client JS asset. */
export const CLIENT_JS_PATH = "/assets/client.js"
/** The public path for the client CSS asset. */
export const CLIENT_CSS_PATH = "/assets/client.css"

/**
 * Create an asset interceptor serving the built client bundle (dev).
 *
 * @param cwd - The project root.
 * @returns A `(request) => Response | undefined` handler (builds lazily).
 */
export function createClientAssetHandler(cwd: string): (request: Request) => Promise<Response | undefined> {
	let built: ClientAssets | null | undefined
	return async (request: Request) => {
		const pathname = new URL(request.url).pathname
		if (pathname !== CLIENT_JS_PATH && pathname !== CLIENT_CSS_PATH) return undefined
		if (built === undefined) built = await buildClient(cwd)
		if (built === null) return undefined
		const isCss = pathname === CLIENT_CSS_PATH
		return new Response(isCss ? built.css : built.js, {
			headers: {
				"content-type": isCss ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8",
				"cache-control": "no-store",
			},
		})
	}
}
