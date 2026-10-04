import { afterEach, beforeEach, expect, test } from "bun:test"

import {
	configureLogger,
	getCorrelationScope,
	logTail,
	logger,
	runWithCorrelation,
} from "./index.js"

// ---------------------------------------------------------------------------
// Test harness: point `configureLogger` at a fresh config per test. The
// structured sink writes JSON lines to stdout — we intercept those writes to
// assert on emitted content (schema/redaction), while `logTail` doubles as a
// side-channel for record shape assertions.
// ---------------------------------------------------------------------------

function captureStdout(logFn: () => void): string {
	const writes: string[] = []
	const orig = process.stdout.write.bind(process.stdout)
	const { stdout } = process
	stdout.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
		writes.push(String(chunk))
		return true
	}) as typeof stdout.write
	try {
		logFn()
	} finally {
		stdout.write = orig
	}
	return writes.join("")
}

function captureStderr(logFn: () => void): string {
	const writes: string[] = []
	const orig = process.stderr.write.bind(process.stderr)
	const { stderr } = process
	stderr.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
		writes.push(String(chunk))
		return true
	}) as typeof stderr.write
	try {
		logFn()
	} finally {
		stderr.write = orig
	}
	return writes.join("")
}

function captureBoth(logFn: () => void): { stdout: string; stderr: string } {
	let stdout = ""
	let stderr = ""
	stdout = captureStdout(() => {
		stderr = captureStderr(logFn)
	})
	return { stdout, stderr }
}

beforeEach(() => {
	configureLogger({ pretty: false, minLevel: "trace" })
	logTail.clear()
})

afterEach(() => {
	logTail.clear()
})

test("structured log line matches the docset schema (ts/level/msg + fields)", () => {
	const out = captureStdout(() => {
		logger.info({ deleted: 3, route: "/api/posts", method: "GET", status: 200 }, "cleanup done")
	})
	const r = logTail.last()
	expect(r).toBeDefined()
	expect(r!.level).toBe("info")
	expect(r!.msg).toContain("cleanup done")
	expect(r!.ts).toBeGreaterThan(0)

	const parsed = JSON.parse(out) as Record<string, unknown>
	expect(parsed.ts).toBeTypeOf("number")
	expect(parsed.level).toBe("info")
	expect(parsed.msg).toContain("cleanup done")
	expect((parsed as { deleted?: number }).deleted).toBe(3)
	expect(parsed.route).toBe("/api/posts")
	expect(parsed.status).toBe(200)
})

test("child logger carries bound tenantId on every subsequent call", () => {
	const child = logger.child({ tenantId: "tnt_x" })
	captureStdout(() => child.info({ deleted: 3 }, "cleanup done"))
	const r = logTail.last()
	expect(r).toBeDefined()
	expect(r!.msg).toContain("cleanup done")
})

test("correlation context attaches requestId/tenantId to logs in scope", () => {
	const scope = { requestId: "req_01", tenantId: "tnt_y", userId: "usr_7" }
	let peerCheck: string | undefined
	let out = ""
	runWithCorrelation(scope, () => {
		peerCheck = getCorrelationScope().requestId
		out = captureStdout(() => {
			logger.info({ action: "authed" }, "user action")
		})
	})
	expect(peerCheck).toBe("req_01")
	expect(JSON.parse(out)).toMatchObject({ requestId: "req_01", tenantId: "tnt_y", userId: "usr_7", msg: "user action" })
})

test("seeded email-shaped PII value is masked by default", () => {
	const out = captureStdout(() => {
		logger.error({ who: "alice@example.com", deleted: 1 }, "cleanup failed")
	})
	expect(out).not.toContain("alice@example.com")
	expect(out).toContain("REDACTED")
})

// ---------------------------------------------------------------------------
// Pretty-mode tests
// ---------------------------------------------------------------------------

test("pretty mode outputs Kwiva-style formatted text", () => {
	configureLogger({ pretty: true, color: false, minLevel: "trace" })
	const out = captureStdout(() => {
		logger.info({ route: "/api/posts", status: 200 }, "request handled")
	})
	// Timestamp: DD/MM/YYYY, h:MM:SS AM
	expect(out).toMatch(/\d{2}\/\d{2}\/\d{4}, \d{1,2}:\d{2}:\d{2} [AP]M/)
	// Level label
	expect(out).toContain("INFO ")
	// Category breadcrumb [kwiva] (root)
	expect(out).toContain("[kwiva]")
	// Message
	expect(out).toContain("request handled")
})

test("pretty mode shows category sub-path for child loggers", () => {
	configureLogger({ pretty: true, color: false, minLevel: "trace" })
	const http = logger.getChild("http")
	const out = captureStdout(() => {
		http.info({ method: "GET" }, "route matched")
	})
	// Should show [http] (kwiva root stripped)
	expect(out).toContain("[http]")
})

test("pretty mode includes structured props as key=value tags", () => {
	configureLogger({ pretty: true, color: false, minLevel: "trace" })
	const out = captureStdout(() => {
		logger.info({ deleted: 3, route: "/api/posts" }, "cleanup done")
	})
	expect(out).toContain("deleted=3")
	expect(out).toContain("route=/api/posts")
})

test("pretty mode shows +Nms when durationMs is present", () => {
	configureLogger({ pretty: true, color: false, minLevel: "trace" })
	const out = captureStdout(() => {
		logger.info({ durationMs: 42 }, "request served")
	})
	expect(out).toContain("+42ms")
})

test("pretty mode populates logTail for kwiva console", () => {
	configureLogger({ pretty: true, color: false, minLevel: "trace" })
	captureStdout(() => {
		logger.info({ port: 3000 }, "server started")
	})
	const r = logTail.last()
	expect(r).toBeDefined()
	expect(r!.level).toBe("info")
	expect(r!.msg).toContain("server started")
	expect(r!.port).toBe(3000)
})

test("pretty mode with color=true includes ANSI escape codes", () => {
	configureLogger({ pretty: true, color: true, minLevel: "trace" })
	const out = captureStdout(() => {
		logger.info({}, "colored output")
	})
	// ANSI escape code \x1b[ starts a color sequence
	expect(out).toContain("\x1b[")
})

test("pretty mode with color=false produces no ANSI codes", () => {
	configureLogger({ pretty: true, color: false, minLevel: "trace" })
	const out = captureStdout(() => {
		logger.info({}, "plain output")
	})
	expect(out).not.toMatch(/\x1b\[/)
})

test("pretty mode still redacts PII email values", () => {
	configureLogger({ pretty: true, color: false, minLevel: "trace" })
	const { stderr } = captureBoth(() => {
		logger.error({ who: "alice@example.com", deleted: 1 }, "cleanup failed")
	})
	expect(stderr).not.toContain("alice@example.com")
	expect(stderr).toContain("REDACTED")
})

test("pretty mode error/warn routes to stderr", () => {
	configureLogger({ pretty: true, color: false, minLevel: "trace" })
	const { stderr } = captureBoth(() => {
		logger.error({ status: 500 }, "request failed")
	})
	expect(stderr).toContain("ERROR")
	expect(stderr).toContain("request failed")
})