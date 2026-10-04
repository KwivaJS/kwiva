// Request/tenant correlation carrier. See docs/framework/engineering/03.
//
// Correlation keys (`requestId`, `traceId`, `spanId`, `tenantId`, `userId`)
// attach to every log line within the callback's scope. The AsyncLocalStorage
// instance doubles as LogTape's `contextLocalStorage` so that
// `@logtape/logtape` automatically injects the active scope into every record.

import { AsyncLocalStorage } from "node:async_hooks"

/** The shape of a correlation scope. Every key maps to a string except
 * `spanId` which can be a string (it's the OTel convention). */
export interface CorrelationScope {
	requestId?: string
	traceId?: string
	spanId?: string
	tenantId?: string
	userId?: string
	/** Freeform keys from middleware/handlers. */
	[key: string]: unknown
}

/** The process-global AsyncLocalStorage that carries the active scope. */
export const correlationStore = new AsyncLocalStorage<CorrelationScope>()

/** Run `callback` with the given scope as the active correlation context.
 * Every `logger.info(...)` call inside the callback will automatically
 * carry the scope's keys as log-record properties (via LogTape's
 * `contextLocalStorage` hook in `configureLogger`). */
export function runWithCorrelation<T>(scope: CorrelationScope, callback: () => T): T {
	return correlationStore.run(scope, callback)
}

/** Get the current correlation scope (or an empty object if none). */
export function getCorrelationScope(): CorrelationScope {
	return correlationStore.getStore() ?? {}
}