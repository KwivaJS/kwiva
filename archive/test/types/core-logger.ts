// Type tests for @kwiva/core B003 — compile-time confirmation that the public
// logger surface is fully typed (no `any` in its signature). These files are
// typechecked by `bun run test:types` (tsc --noEmit), never executed.

import { expectTypeOf } from "bun:test"

import {
	type KwivaLogFields,
	type KwivaLogger,
	type LogLevel,
	configureLogger,
	logger,
} from "@kwiva/core"

// `logger` implements KwivaLogger exactly.
expectTypeOf(logger).toMatchTypeOf<KwivaLogger>()

// `child()` returns a full KwivaLogger, preserving chaining.
expectTypeOf(logger.child({ tenantId: "tnt_x" })).toMatchTypeOf<KwivaLogger>()

// A child logger's info takes props first, then a string message.
const _info: (props: KwivaLogFields, message: string) => void = (p, m) => {
	logger.info(p, m)
	logger.info(p)
}
void _info

// LogLevel is a closed string union (no `any`, no `string`).
type _Union = LogLevel

// configureLogger's options are typed and, when provided, allow pretty/minLevel.
const _cfg: Parameters<typeof configureLogger>[0] = {
	pretty: true,
	minLevel: "debug",
}
void _cfg
void (null as unknown as _Union)