// Type tests for @kwiva/http B011 — macro option signatures are checked at
// compile time. Typechecked by `bun run test:types` (tsc --noEmit), not run.

import { expectTypeOf } from "bun:test"

import { defineMacro, macrosOf, type Macro, type MacroOptions, type RouteOptions } from "@kwiva/http"

const auth = defineMacro("auth", (value: boolean, route) => {
	if (value) route.beforeHandle.push(() => undefined)
})

const cached = defineMacro("cached", (value: number, route) => {
	route.afterHandle.push((_ctx, result) => result)
})

const macros = macrosOf({ auth, cached })
type Opts = MacroOptions<typeof macros>

// Correct macro option values typecheck.
const good: Opts = { auth: true, cached: 60 }
void good

// @ts-expect-error — `auth` expects a boolean, not a string.
const badAuth: Opts = { auth: "yes" }
void badAuth

// @ts-expect-error — `cached` expects a number, not a string.
const badCached: Opts = { cached: "60" }
void badCached

// RouteOptions accepts arbitrary macro keys alongside the reserved ones.
const routeOptions: RouteOptions = { auth: true, cached: 60, status: 201, cache: { maxAge: 60 } }
void routeOptions

// Each macro preserves its declared value type.
expectTypeOf(auth).toMatchTypeOf<Macro<boolean>>()
expectTypeOf(cached).toMatchTypeOf<Macro<number>>()
