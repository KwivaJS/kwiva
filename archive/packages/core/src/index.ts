// @kwiva/core — the framework leaf. See docs/framework.
// B003: LogTape-backed logger (ADR-0022).

export {
	configureLogger,
	getKwivaLogger,
	logTail,
	logger,
	type KwivaLogFields,
	type KwivaLogRecord,
	type KwivaLogger,
	type LogLevel,
	type LoggerOptions,
} from "./logger.js"

export {
	getCorrelationScope,
	runWithCorrelation,
	type CorrelationScope,
} from "./context.js"

export { REDACTED_FIELDS, VALUE_REDACTION_PATTERNS } from "./redaction-defaults.js"

export {
	type CacheRouteRule,
	type CorsRouteRule,
	type RateLimitRouteRule,
	type RouteRules,
	type RouteRulesMap,
} from "./route-rules.js"