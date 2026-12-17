// @kwivajs/core resilience domain: circuit breakers and bulkheads (ADR-0146).
export { bulkhead } from "./bulkhead";
export type { Bulkhead, BulkheadOptions, BulkheadStats } from "./bulkhead";
export { circuitBreaker } from "./breaker";
export type {
  BreakerClock,
  BreakerStateChange,
  BreakerStats,
  CircuitBreaker,
  CircuitBreakerOptions,
} from "./breaker";
export { BulkheadFullError, CircuitOpenError } from "./errors";
export type { BreakerState } from "./state";
