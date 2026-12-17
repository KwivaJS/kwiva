// @kwivajs/http — health domain: defineHealthCheck units, the timeout-isolated
// runner, built-in database/cache probes, and Response/handler builders for
// liveness + readiness routes.
export { defineHealthCheck, resolveHealthCheck } from "./define-health-check";
export type {
  HealthCheck,
  HealthCheckContext,
  HealthCheckFn,
  HealthCheckResult,
} from "./define-health-check";
export {
  DEFAULT_HEALTH_TIMEOUT_MS,
  runHealthChecks,
} from "./run-health-checks";
export type {
  HealthCheckEntry,
  HealthCheckInput,
  HealthCheckMap,
  HealthCheckReport,
  RunHealthChecksOptions,
} from "./run-health-checks";
export { cacheCheck, databaseCheck } from "./builtin";
export { healthResponse, livenessResponse } from "./health-response";
export type { HealthMode, HealthResponseOptions } from "./health-response";
export { createHealthHandler } from "./create-health-handler";
export type {
  HealthHandler,
  HealthHandlerOptions,
  HealthMountBuilder,
  HealthRoute,
} from "./create-health-handler";
export { validateHealthConfig } from "./config";
export type { HealthConfig } from "./config";
export { createHealthController } from "./controller";
