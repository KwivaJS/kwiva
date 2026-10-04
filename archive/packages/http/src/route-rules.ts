// Engine route-rule mapping + merging. See
// docs/framework/application/03-configuration.md.
//
// Route rules are the `kwiva.config.ts > routes` surface: a `{ pattern: rules }`
// map that the framework folds onto the Nitro engine's `routeRules` config at
// build time. There is no app-facing factory for these — they are declarative
// configuration (ADR-0019's factory list no longer includes a server-route
// factory).

import type { RouteRules, RouteRulesMap } from "@kwiva/core"

export type {
	CacheRouteRule,
	CorsRouteRule,
	RateLimitRouteRule,
	RouteRules,
	RouteRulesMap,
} from "@kwiva/core"

/**
 * Convert Kwiva `RouteRules` into the engine's route-rule object shape.
 *
 * `cache` is normalized to Nitro's `{ maxAge, swr, staleMaxAge, tags, ... }`
 * (booleans become `1`/`0`); everything else maps through unchanged.
 *
 * @param rules - The Kwiva route rules.
 * @returns The engine route-rule object.
 */
export function toEngineRouteRules(rules: RouteRules): Record<string, unknown> {
	const out: Record<string, unknown> = {}
	for (const [key, value] of Object.entries(rules)) {
		if (value === undefined) continue
		if (key === "cache") {
			if (value === true) {
				out.cache = true
			} else if (typeof value === "object" && value !== null) {
				const { swr, ...rest } = value as Record<string, unknown>
				const normalized: Record<string, unknown> = { ...rest }
				if (swr !== undefined) normalized.swr = swr ? 1 : 0
				out.cache = normalized
			}
			continue
		}
		out[key] = value
	}
	return out
}

/**
 * Fold a `{ pattern: rules }` map into a single engine `routeRules` map.
 *
 * @param routes - The route-rule map (`kwiva.config.ts > routes`).
 * @returns A `{ [pattern]: engineRules }` map.
 */
export function toRouteRules(routes: RouteRulesMap): Record<string, Record<string, unknown>> {
	const rules: Record<string, Record<string, unknown>> = {}
	for (const [pattern, value] of Object.entries(routes)) rules[pattern] = toEngineRouteRules(value)
	return rules
}

/**
 * Merge route-rule maps by pattern; later maps win on a per-key basis.
 *
 * Precedence (low → high): `src/config/**` defaults → `kwiva.config.ts > routes`
 * → `defineController` / `defineModel` inline options.
 *
 * @param maps - Route-rule maps in ascending precedence order.
 * @returns The merged map.
 */
export function mergeRouteRules(...maps: Array<RouteRulesMap | undefined>): RouteRulesMap {
	const merged: RouteRulesMap = {}
	for (const map of maps) {
		if (map === undefined) continue
		for (const [pattern, rules] of Object.entries(map)) {
			merged[pattern] = { ...(merged[pattern] ?? {}), ...rules }
		}
	}
	return merged
}
