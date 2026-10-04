// Kwiva's public `logger` API. See docs/framework/engineering/03-observability.md.
// Implemented as a thin wrapper over LogTape v2 (ADR-0022): app code never
// imports `@logtape/*` directly — it imports `logger` from `@kwiva/core`.
//
// Public surface (matches the docset exactly):
//   logger.info({ ... }, 'message')      // structured properties + message
//   logger.child({ tenantId })            // bound-context logger
//   logger.debug/trace/warn/error/fatal   // same shapes
//
// The docset's (properties, message) order is mapped onto LogTape's
// (message, properties) order. Correlation keys (requestId/traceId/spanId/
// tenantId/userId) are merged from the calling context via LogTape's
// context-local storage (see context.ts).

import {
	configureSync,
	getLogger,
	type Logger as LogTapeLogger,
	type Sink,
} from "@logtape/logtape"
import { redactByField } from "@logtape/redaction"
import { correlationStore } from "./context.js"
import { REDACTED_FIELDS, VALUE_REDACTION_PATTERNS } from "./redaction-defaults.js"
import { kwivaLogFormatter } from "./logger-format.js"

// ---------------------------------------------------------------------------
// Re-exported types (LogTape-free public surface)
// ---------------------------------------------------------------------------

/** The six docset log levels. Kept as a string union so `@kwiva/core` has
 * zero LogTape type leakage. */
export type LogLevel = "trace" | "debug" | "info" | "warning" | "error" | "fatal"

/** Structured-field keys that every Kwiva log line carries (docset schema). */
export interface KwivaLogFields {
	requestId?: string
	traceId?: string
	spanId?: string
	route?: string
	method?: string
	status?: number
	durationMs?: number
	tenantId?: string
	userId?: string
	[key: string]: unknown
}

/** Options for `configureLogger`. */
export interface LoggerOptions {
	/**
	 * Pretty-print for local development (the docset's `logs: { pretty: true }`
	 * config flag). Defaults to `false`. Wired from `src/config/telemetry.ts`
	 * in B012.
	 */
	pretty?: boolean
	/**
	 * Enable ANSI color codes in pretty mode. Defaults to auto-detect:
	 * `true` when `process.stdout.isTTY` and `NO_COLOR` is unset.
	 * Ignored when `pretty` is `false`.
	 */
	color?: boolean
	/**
	 * Minimum level below which records are dropped. Defaults to `"info"`.
	 */
	minLevel?: LogLevel
}

// ---------------------------------------------------------------------------
// KwivaLogger interface
// ---------------------------------------------------------------------------

/** The Kwiva logger's public methods. Modeled on the docset's `logger` +
 * `logger.child({...})` surface. */
export interface KwivaLogger {
	readonly category: readonly string[]

	trace(props: KwivaLogFields, message: string): void
	trace(props: KwivaLogFields): void
	debug(props: KwivaLogFields, message: string): void
	debug(props: KwivaLogFields): void
	info(props: KwivaLogFields, message: string): void
	info(props: KwivaLogFields): void
	warn(props: KwivaLogFields, message: string): void
	warn(props: KwivaLogFields): void
	error(props: KwivaLogFields, message: string): void
	error(props: KwivaLogFields): void
	fatal(props: KwivaLogFields, message: string): void
	fatal(props: KwivaLogFields): void

	/** Returns a logger whose subsequent calls carry `props` automatically. */
	child(props: KwivaLogFields): KwivaLogger

	/** Returns a logger scoped to a sub-category (e.g. `kwiva.http`). */
	getChild(subcategory: string): KwivaLogger
}

// ---------------------------------------------------------------------------
// Internal adapter — the docset's (props, msg?) → LogTape's (msg, props?)
// ---------------------------------------------------------------------------

/**
 * Adapter that bridges the docset's `(props, msg?)` call signature onto
 * LogTape's `(msg, props?)` order. Every `KwivaLogger` instance returned by
 * `logger`, `logger.child()`, and `getKwivaLogger()` is this class.
 *
 * The adapter merges bound properties (from `child()`) with per-call props,
 * producing structured JSON lines that match the Kwiva log schema.
 *
 * @see KwivaLogger
 * @see logger
 * @see getKwivaLogger
 */
class LoggerAdapter implements KwivaLogger {
	readonly category: readonly string[]

	private constructor(
		private base: LogTapeLogger,
		private bound: Record<string, unknown> = {},
	) {
		this.category = this.base.category
	}

	/**
	 * Wrap an existing LogTape logger with the Kwiva adapter.
	 *
	 * @param lt - The LogTape logger to wrap.
	 * @returns A `KwivaLogger` with the docset's `(props, msg?)` call signature.
	 */
	static fromLogTape(lt: LogTapeLogger): KwivaLogger {
		return new LoggerAdapter(lt)
	}

	/** Emit a log record at the given level, merging bound and per-call props. */
	#at(level: LogLevel, props: Record<string, unknown>, message?: string): void {
		const merged = { ...this.bound, ...props }
		if (message != null) {
			this.base[level](message, merged)
		} else {
			this.base[level](merged)
		}
	}

	/** Log at the `trace` level. */
	trace(props: KwivaLogFields, message?: string): void { this.#at("trace", props, message) }
	/** Log at the `debug` level. */
	debug(props: KwivaLogFields, message?: string): void { this.#at("debug", props, message) }
	/** Log at the `info` level. */
	info(props: KwivaLogFields, message?: string): void { this.#at("info", props, message) }
	/** Log at the `warning` level. */
	warn(props: KwivaLogFields, message?: string): void { this.#at("warning", props, message) }
	/** Log at the `error` level. */
	error(props: KwivaLogFields, message?: string): void { this.#at("error", props, message) }
	/** Log at the `fatal` level. */
	fatal(props: KwivaLogFields, message?: string): void { this.#at("fatal", props, message) }

	/**
	 * Return a new logger whose subsequent calls carry `props` automatically.
	 *
	 * Bound properties are merged with per-call properties, with per-call
	 * values taking precedence on key collisions.
	 *
	 * @param props - Properties to bind to every future log record.
	 * @returns A new `KwivaLogger` with the bound properties.
	 */
	child(props: KwivaLogFields): KwivaLogger {
		return new LoggerAdapter(this.base, { ...this.bound, ...props })
	}

	/**
	 * Return a logger scoped to a sub-category (e.g. `["kwiva", "http"]`).
	 *
	 * Category-scoped loggers inherit any properties bound via `child()`.
	 *
	 * @param subcategory - The sub-category name to append.
	 * @returns A new `KwivaLogger` scoped to the sub-category.
	 */
	getChild(subcategory: string): KwivaLogger {
		return new LoggerAdapter(this.base.getChild(subcategory), this.bound)
	}
}

// ---------------------------------------------------------------------------
// Structured JSON sink — emits the docset's schema at top level
// ---------------------------------------------------------------------------

/** Recursively redact string values matching a set of patterns. */
function redactValues(obj: unknown): unknown {
	if (typeof obj === "string") {
		let result = obj
		for (const pat of VALUE_REDACTION_PATTERNS) {
			result = result.replaceAll(pat.pattern, pat.replacement as string)
		}
		return result
	}
	if (Array.isArray(obj)) return obj.map(redactValues)
	if (obj != null && typeof obj === "object") {
		const out: Record<string, unknown> = {}
		for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
			out[k] = REDACTED_FIELDS.some(f =>
				typeof f === "string" ? f === k : f.test(k),
			) ? "[REDACTED]"
			: redactValues(v)
		}
		return out
	}
	return obj
}

/** A Sink that emits structured JSON lines matching the docset schema:
 * `{ ts, level, msg, ...properties }` and records them into `logTail`. */
function structuredJsonSink(): Sink {
	return (record) => {
		const redacted = redactValues(record.properties) as Record<string, unknown>
		const line = {
			ts: record.timestamp,
			level: record.level,
			msg: record.message.join(""),
			...redacted,
		}
		logTail.push(line)
		process.stdout.write(JSON.stringify(line) + "\n")
	}
}

/** A Sink that emits Kwiva-style pretty text and also records into `logTail`
 * (keeps `kwiva console` working in pretty mode). Writes directly to
 * stdout (info/debug/trace) or stderr (error/warning/fatal). */
function prettyConsoleSink(color: boolean): Sink {
	const format = kwivaLogFormatter(color)
	return (record) => {
		const redacted = redactValues(record.properties) as Record<string, unknown>
		logTail.push({
			ts: record.timestamp,
			level: record.level,
			msg: record.message.join(""),
			...redacted,
		})
		const text = format({ ...record, properties: redacted })
		const stream = record.level === "error" || record.level === "warning" || record.level === "fatal"
			? process.stderr
			: process.stdout
		stream.write(text)
	}
}

// ---------------------------------------------------------------------------
// In-memory ring buffer backing `app.logs.tail(...)` inside `kwiva console`
// ---------------------------------------------------------------------------

/** A rendered log record as consumed by `app.logs.tail(20)` and
 * `app.trace.last()` inside `kwiva console` (engineering/03). */
export interface KwivaLogRecord {
	ts: number
	level: string
	msg: string
	requestId?: string
	traceId?: string
	spanId?: string
	route?: string
	method?: string
	status?: number
	durationMs?: number
	tenantId?: string
	userId?: string
}

/**
 * In-memory ring buffer that stores recent structured log records.
 *
 * The buffer is consumed by `kwiva console` via `logTail.tail(20)` to show
 * the most recent log lines. Each `structuredJsonSink` invocation pushes
 * a record into this buffer automatically.
 *
 * Capacity: the buffer retains at most **4096** records; older records are
 * evicted in FIFO order when the limit is exceeded.
 *
 * This class is **not** thread-safe; all mutations happen on the same event
 * loop tick in Bun's single-threaded model.
 *
 * @example
 * ```ts
 * // Retrieve the 10 most recent log records.
 * const recent = logTail.tail(10)
 * for (const record of recent) {
 *   console.log(record.level, record.msg)
 * }
 * ```
 *
 * @see KwivaLogRecord
 * @see logTail
 */
export class LogTail {
	private records: KwivaLogRecord[] = []

	/**
	 * Append a record to the buffer, discarding the oldest if capacity is
	 * exceeded. The record is shallow-copied to prevent external mutation.
	 *
	 * @param record - The structured log record to store.
	 */
	push(record: KwivaLogRecord): void {
		this.records.push({ ...record })
		if (this.records.length > 4096) this.records.shift()
	}

	/**
	 * Return the last `count` records (default 20), most recent last.
	 *
	 * @param count - Maximum number of records to return. Defaults to `20`.
	 * @returns A slice of the buffer containing the most recent records.
	 */
	tail(count = 20): KwivaLogRecord[] {
		return this.records.slice(-count)
	}

	/**
	 * Return the most recent record, or `undefined` if the buffer is empty.
	 *
	 * @returns The latest log record, or `undefined`.
	 */
	last(): KwivaLogRecord | undefined {
		return this.records[this.records.length - 1]
	}

	/**
	 * Discard all buffered records.
	 *
	 * Intended for test isolation; production code should not need to call
	 * this directly.
	 */
	clear(): void {
		this.records = []
	}
}

/**
 * The process-global log tail instance. `kwiva console` calls
 * `logTail.tail(20)` to display recent structured records.
 *
 * @see LogTail
 */
export const logTail = new LogTail()

// ---------------------------------------------------------------------------
// configureLogger — called optionally by B012 telemetry config
// ---------------------------------------------------------------------------

let isConfigured = false

/**
 * Configure `@kwiva/core`'s logger. Idempotent — calling again re-installs the
 * sinks. This is **optional**: the module-level `logger` export works without
 * it, defaulting to JSON output at the `info` level. B012 calls this with
 * `pretty: true` in dev mode.
 */
export function configureLogger(options: LoggerOptions = {}): void {
	const { pretty = false, minLevel = "info" } = options
	const color = options.color ?? (process.env.NO_COLOR == null && Boolean(process.stdout.isTTY))

	const baseSink: Sink = pretty
		? prettyConsoleSink(color)
		: structuredJsonSink()

	const sink = redactByField(baseSink, { fieldPatterns: REDACTED_FIELDS, action: "delete" })

	configureSync({
		sinks: { kwiva: sink },
		contextLocalStorage: correlationStore,
		loggers: [
			{
				category: ["kwiva"],
				sinks: ["kwiva"],
				lowestLevel: minLevel,
			},
			{
				category: ["logtape"],
				sinks: ["kwiva"],
				lowestLevel: "error",
			},
		],
		reset: isConfigured,
	})
	isConfigured = true
}

// ---------------------------------------------------------------------------
// Public values
// ---------------------------------------------------------------------------

/** The `logger` value documented across the Kwiva docset. Category root is
 * `["kwiva"]`; sub-categories follow `['kwiva', <package>]` via child(). */
export const logger: KwivaLogger = LoggerAdapter.fromLogTape(getLogger(["kwiva"]))

// Bootstrap the docset contract that `logger.info(...)` produces structured
// JSON out of the box. `configureLogger` is idempotent, so B012's telemetry
// config can re-configure (pretty/minLevel) later.
configureLogger()

/** Low-level alias for framework packages that need a scoped Kwiva logger. */
export function getKwivaLogger(category: string[] = []): KwivaLogger {
	return LoggerAdapter.fromLogTape(getLogger(["kwiva", ...category]))
}