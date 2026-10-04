// History adapters — memory (tests/SSR), browser, and hash.
// See docs/framework/frontend/01-routing.md.

import type { RouterHistory, RouterLocation } from "./types.js"

/**
 * Parse a URL (absolute or path-relative) into a `RouterLocation`.
 *
 * @param url - The URL or path string.
 * @param base - Base used for relative URLs (default `http://localhost`).
 */
export function parseLocation(url: string, base = "http://localhost"): RouterLocation {
	const parsed = new URL(url, base)
	return { pathname: parsed.pathname, search: parsed.search, hash: parsed.hash }
}

/**
 * Create an in-memory history (used for tests and server rendering).
 *
 * @param initial - The initial path.
 */
export function createMemoryHistory(initial = "/"): RouterHistory {
	let entries: RouterLocation[] = [parseLocation(initial)]
	let index = 0
	const listeners = new Set<(location: RouterLocation) => void>()

	const notify = (): void => {
		for (const listener of listeners) listener(entries[index]!)
	}
	const navigate = (to: string, replace: boolean): void => {
		const location = parseLocation(to)
		if (replace) entries[index] = location
		else {
			entries = entries.slice(0, index + 1)
			entries.push(location)
			index += 1
		}
		notify()
	}

	return {
		get location() {
			return entries[index]!
		},
		listen(listener) {
			listeners.add(listener)
			return () => listeners.delete(listener)
		},
		push: (to) => navigate(to, false),
		replace: (to) => navigate(to, true),
		back() {
			if (index > 0) {
				index -= 1
				notify()
			}
		},
	}
}

/**
 * Create a browser-history adapter. Throws outside a browser environment.
 */
export function createBrowserHistory(): RouterHistory {
	if (typeof window === "undefined") throw new Error("createBrowserHistory requires a browser environment")
	const listeners = new Set<(location: RouterLocation) => void>()
	const read = (): RouterLocation => parseLocation(window.location.href)
	window.addEventListener("popstate", () => {
		const location = read()
		for (const listener of listeners) listener(location)
	})
	return {
		get location() {
			return read()
		},
		listen(listener) {
			listeners.add(listener)
			return () => listeners.delete(listener)
		},
		push(to) {
			window.history.pushState({}, "", to)
			const location = read()
			for (const listener of listeners) listener(location)
		},
		replace(to) {
			window.history.replaceState({}, "", to)
			const location = read()
			for (const listener of listeners) listener(location)
		},
		back() {
			window.history.back()
		},
	}
}
