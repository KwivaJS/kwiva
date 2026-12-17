// @kwivajs/events — bus domain: catalog, middleware, delivery driver, internal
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
  createEventsRuntime,
  disposeEventBus,
  getEventBus,
  getMountedListener,
  installEventBus,
  listMountedListeners,
  mountEventUnits,
  registerMountedListener,
} from "./install";
export type {
  EventsRuntime,
  EventsRuntimeOptions,
  MountableListener,
  MountedListener,
} from "./install";
export { matchesPattern } from "./pattern";
export { getTransactionHook, setTransactionHook } from "./transaction";
export type { TransactionHook } from "./transaction";
