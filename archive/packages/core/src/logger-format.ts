// Kwiva's custom log formatter — NestJS-referenced, Kwiva-distinct.
// Uses picocolors for explicit color control (TTY/NO_COLOR/--no-color).
//
// Layout:
//   DD/MM/YYYY, h:MM:SS AM  LEVEL  [category]  message  +dur
//
// Example:
//   09/12/2026, 9:05:00 AM  INFO  [http]  Mapped {/api/todos, POST} route  +12ms

import { createColors, type Colors } from "picocolors"
import type { LogLevel } from "./logger.js"

// ---------------------------------------------------------------------------
// Level → color mapping
// ---------------------------------------------------------------------------

const LEVEL_COLORS: Record<LogLevel, keyof Pick<Colors, "cyan" | "magenta" | "green" | "yellow" | "red">> = {
	trace: "cyan",
	debug: "magenta",
	info: "green",
	warning: "yellow",
	error: "red",
	fatal: "red",
}

const LEVEL_LABELS: Record<LogLevel, string> = {
	trace: "TRACE",
	debug: "DEBUG",
	info: "INFO ",
	warning: "WARN ",
	error: "ERROR",
	fatal: "FATAL",
}

// ---------------------------------------------------------------------------
// Timestamp — DD/MM/YYYY, h:MM:SS AM (NestJS-style, locale-free)
// ---------------------------------------------------------------------------

function formatTimestamp(ts: number, pc: Colors): string {
	const d = new Date(ts)
	const dd = String(d.getDate()).padStart(2, "0")
	const mm = String(d.getMonth() + 1).padStart(2, "0")
	const yyyy = d.getFullYear()
	const hh12 = d.getHours() % 12 || 12
	const min = String(d.getMinutes()).padStart(2, "0")
	const sec = String(d.getSeconds()).padStart(2, "0")
	const ampm = d.getHours() >= 12 ? "PM" : "AM"
	return pc.dim(`${dd}/${mm}/${yyyy}, ${hh12}:${min}:${sec} ${ampm}`)
}

// ---------------------------------------------------------------------------
// Category breadcrumb — drop leading "kwiva", join rest with "."
// ---------------------------------------------------------------------------

function formatCategory(category: readonly string[]): string {
	const segments = category[0] === "kwiva" ? category.slice(1) : [...category]
	if (segments.length === 0) return `[${category.join(".")}]`
	return `[${segments.join(".")}]`
}

// ---------------------------------------------------------------------------
// Props → dimmed key=value tags
// ---------------------------------------------------------------------------

const SKIP_KEYS = new Set(["durationMs"])

function formatProps(props: Record<string, unknown>, pc: Colors): string {
	const entries = Object.entries(props).filter(([k]) => !SKIP_KEYS.has(k))
	if (entries.length === 0) return ""
	const parts = entries.map(([k, v]) => {
		const val = typeof v === "string" ? v
			: v === undefined ? "undefined"
			: v === null ? "null"
			: typeof v === "object" ? JSON.stringify(v)
			: String(v)
		return `${k}=${val}`
	})
	return pc.dim(parts.join("  "))
}

// ---------------------------------------------------------------------------
// Kwiva log formatter — public
// ---------------------------------------------------------------------------

/**
 * Create a Kwiva-style log formatter.
 *
 * Layout: `DD/MM/YYYY, h:MM:SS AM  LEVEL  [category]  message  +dur`
 *
 * Level colors (NestJS-referenced, foreground-only):
 *   TRACE → cyan, DEBUG → magenta, INFO → green,
 *   WARN → yellow, ERROR → red, FATAL → bold red
 *
 * @param color - Whether to emit ANSI color codes.
 * @returns A LogTape `TextFormatter`.
 */
export function kwivaLogFormatter(color: boolean): (record: {
	readonly category: readonly string[]
	readonly level: LogLevel
	readonly message: readonly unknown[]
	readonly timestamp: number
	readonly properties: Record<string, unknown>
}) => string {
	const pc = createColors(color)

	return (record) => {
		const ts = formatTimestamp(record.timestamp, pc)
		const label = LEVEL_LABELS[record.level]
		const levelColor = LEVEL_COLORS[record.level]
		const colored = record.level === "fatal" ? pc.bold(pc.red(label)) : pc[levelColor](label)
		const cat = pc.dim(formatCategory(record.category))
		const msg = record.message.join("")

		// Duration: extract from props, append as +Nms in level color
		const dur = record.properties.durationMs
		const durStr = typeof dur === "number" ? `  ${pc[levelColor](`+${dur}ms`)}` : ""

		// Remaining props as dim key=value tags
		const propsStr = formatProps(record.properties, pc)
		const propsGap = propsStr.length > 0 ? "  " : ""

		return `${ts}  ${colored}  ${cat}  ${msg}${propsGap}${propsStr}${durStr}\n`
	}
}
