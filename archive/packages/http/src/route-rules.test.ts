// Route rules — engine mapping + precedence merge (kwiva.config.ts > routes).

import { describe, expect, test } from "bun:test"

import { mergeRouteRules, toEngineRouteRules, toRouteRules } from "./route-rules.js"

describe("route rules", () => {
	test("maps cache shorthand to engine maxAge/swr/tags", () => {
		expect(toEngineRouteRules({ cache: { maxAge: 60, swr: true, tags: ["a"] } })).toEqual({
			cache: { maxAge: 60, swr: 1, tags: ["a"] },
		})
		expect(toEngineRouteRules({ cache: true })).toEqual({ cache: true })
	})

	test("passes engine-only rules through unchanged", () => {
		expect(
			toEngineRouteRules({ isr: 300, static: true, redirect: { to: "/new/**", status: 308 } }),
		).toEqual({ isr: 300, static: true, redirect: { to: "/new/**", status: 308 } })
	})

	test("folds a pattern map into engine route rules", () => {
		const map = toRouteRules({
			"/a/**": { isr: 60 },
			"/b/**": { static: true },
		})
		expect(map).toEqual({ "/a/**": { isr: 60 }, "/b/**": { static: true } })
	})

	test("merges by pattern with later maps winning per key", () => {
		const merged = mergeRouteRules(
			{ "/api/**": { cache: { maxAge: 1 }, cors: true } },
			{ "/api/**": { cache: { maxAge: 30 } } },
		)
		expect(merged["/api/**"]).toEqual({ cache: { maxAge: 30 }, cors: true })
	})
})
