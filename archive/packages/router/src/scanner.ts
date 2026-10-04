// File-based route scanning — `src/ui/pages/**` → `RouteRecord[]`.
// Conventions (ADR-0005):
//   index.tsx        → /
//   about.tsx        → /about
//   posts.index.tsx  → /posts
//   posts.$id.tsx    → /posts/$id
//   posts.$id.edit.tsx → /posts/$id/edit
//   files.$.tsx      → /files/$ (splat)
//   settings/profile.tsx → /settings/profile
//   (group)/*.tsx    → route groups are path-neutral
//   __root.tsx       → root layout; _layout.tsx → nested layout
// See docs/framework/frontend/01-routing.md.

import type { RouteRecord } from "./types.js"

const EXTENSION = /\.(tsx|ts|jsx|js)$/

/** Convert a path segment list to a route path. */
function segmentsToPath(segments: string[]): string {
	const path = segments.filter((segment) => segment.length > 0).join("/")
	return path.length === 0 ? "/" : `/${path}`
}

/**
 * Convert a page file path (relative to `src/ui/pages`) into a route record.
 *
 * @param file - The relative file path (POSIX or Windows separators).
 * @returns The route record, or `null` for non-route files (`_`-prefixed parts
 * other than `_layout` are treated as ignored).
 */
export function fileToRoute(file: string): RouteRecord | null {
	const normalized = file.replace(/\\/g, "/")
	if (!EXTENSION.test(normalized)) return null
	const withoutExtension = normalized.replace(EXTENSION, "")
	const segments = withoutExtension.split("/")

	// Root layout.
	if (segments.length === 1 && segments[0] === "__root") return { id: "__root", path: "/" }

	const output: string[] = []
	let isLayout = false
	for (let index = 0; index < segments.length; index++) {
		const raw = segments[index]!
		if (raw.startsWith("(") && raw.endsWith(")")) continue // route group
		const isLast = index === segments.length - 1
		if (!isLast) {
			const folder = raw
			if (folder === "_layout") {
				isLayout = true
				continue
			}
			if (folder.startsWith("_")) continue // ignored folder
			output.push(folder)
			continue
		}
		// Basename may be dotted: posts.$id.edit
		const parts = raw.split(".")
		if (parts.length === 1 && (raw === "_layout" || raw === "__root")) {
			isLayout = true
			continue
		}
		for (let partIndex = 0; partIndex < parts.length; partIndex++) {
			const part = parts[partIndex]!
			if (part === "index") continue
			if (part === "-" || part.startsWith("_")) continue // ignored
			output.push(part)
		}
	}

	const id = withoutExtension.replace(/\//g, ".")
	const record: RouteRecord = { id, path: segmentsToPath(output) }
	if (isLayout) record.meta = { layout: true }
	return record
}

/**
 * Scan a list of page file paths into route records (pure; no filesystem).
 *
 * @param files - Relative file paths under `src/ui/pages`.
 * @returns Route records (skipping non-route files).
 */
export function scanPageFiles(files: readonly string[]): RouteRecord[] {
	const records: RouteRecord[] = []
	for (const file of files) {
		const record = fileToRoute(file)
		if (record !== null) records.push(record)
	}
	return records
}

/**
 * Scan the filesystem for page files under `<cwd>/src/ui/pages`.
 *
 * @param cwd - The project root.
 * @returns Route records.
 */
export async function scanPages(cwd: string): Promise<RouteRecord[]> {
	const glob = new Bun.Glob("**/*.{tsx,ts,jsx,js}")
	const files: string[] = []
	for await (const entry of glob.scan({ cwd: `${cwd}/src/ui/pages`, absolute: false })) {
		files.push(entry)
	}
	return scanPageFiles(files)
}
