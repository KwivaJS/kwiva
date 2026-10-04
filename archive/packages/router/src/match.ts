// Path matching — score-based, supporting `$param`, `:param`, `$`/`*` splats,
// and nested records. See docs/framework/frontend/01-routing.md.

import type { RouteMatch, RouteRecord } from "./types.js"

function segments(path: string): string[] {
	return path.split("/").filter((segment) => segment.length > 0)
}

/**
 * Match a single path pattern against a pathname.
 *
 * Scoring mirrors TanStack Router: static segments outrank params, which
 * outrank splats.
 *
 * @param pattern - The route pattern (`/posts/$id`).
 * @param pathname - The concrete path (`/posts/42`).
 * @returns The params/splat/score, or `null` when it does not match.
 */
export function matchPath(pattern: string, pathname: string): { params: Record<string, string>; splat?: string; score: number } | null {
	const patternSegments = segments(pattern)
	const target = segments(pathname)
	const params: Record<string, string> = {}
	let score = 0
	let targetIndex = 0

	for (let index = 0; index < patternSegments.length; index++) {
		const segment = patternSegments[index]!
		if (segment === "$" || segment === "*" || segment === "$$") {
			const splat = target.slice(targetIndex).join("/")
			params._ = splat
			return { params, splat, score: score + 1 }
		}
		const value = target[targetIndex]
		if (value === undefined) return null
		if (segment.startsWith("$") || segment.startsWith(":")) {
			params[segment.slice(1)] = decodeURIComponent(value)
			score += 2
		} else if (segment === value) {
			score += 3
		} else {
			return null
		}
		targetIndex += 1
	}
	if (targetIndex !== target.length) return null
	return { params, score }
}

/** Flatten nested route records into a list with absolute path patterns. */
export function flattenRoutes(records: readonly RouteRecord[], parentPath = ""): RouteRecord[] {
	const out: RouteRecord[] = []
	for (const record of records) {
		const path = joinPath(parentPath, record.path)
		out.push({ ...record, path })
		if (record.children !== undefined) out.push(...flattenRoutes(record.children, path))
	}
	return out
}

function joinPath(parent: string, child: string): string {
	if (child.startsWith("/")) return child
	const left = parent.endsWith("/") ? parent.slice(0, -1) : parent
	return `${left}/${child}`
}

/**
 * Match every route against a pathname, best match first.
 *
 * @param records - The route records (nested or flat).
 * @param pathname - The concrete path.
 * @returns Matches sorted by descending score.
 */
export function matchRoutes(records: readonly RouteRecord[], pathname: string): RouteMatch[] {
	const flattened = flattenRoutes(records)
	const matches: RouteMatch[] = []
	for (const route of flattened) {
		const match = matchPath(route.path, pathname)
		if (match === null) continue
		const result: RouteMatch = { route, params: match.params, score: match.score }
		if (match.splat !== undefined) result.splat = match.splat
		matches.push(result)
	}
	return matches.sort((a, b) => b.score - a.score)
}
