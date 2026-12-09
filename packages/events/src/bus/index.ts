// @kwiva/events — bus domain: catalog, middleware, delivery driver, internal
// installation and convention-based unit mounting.

export { createEventBus } from "./define-event-bus";
export type {
  BusEnvelope,
  BusEvent,
  BusPatternHandler,
  EventBus,
  EventBusDriver,
  EventBusEntry,
  EventBusMiddleware,
  EventBusOptions,
} from "./define-event-bus";
export {
  disposeEventBus,
  getEventBus,
  installEventBus,
  mountEventUnits,
} from "./install";
export type { MountableListener } from "./install";
export { matchesPattern } from "./pattern";
export { getTransactionHook, setTransactionHook } from "./transaction";
export type { TransactionHook } from "./transaction";
