import { createLogger, defineConfig } from "@kwiva/core";
import type { EventBusMiddleware } from "@kwiva/events";

// `events` — owned by @kwiva/events (EventsConfig). The bus itself is
// installed by the framework; this section only configures delivery and
// middleware. EVENTS_* overrides apply per field.
//
// `sync` makes event→mail/activity/cache side effects observable in tests;
// `afterResponse` (or `queued`) opts into bus-level deferred delivery.
const logger = createLogger({ level: "info" }).child({
  scope: "ticket-event-bus",
});

const logEvents: EventBusMiddleware = (envelope, next) => {
  logger.info("ticket event", {
    event: envelope.name,
    driver: envelope.driver,
    workspaceId: (envelope.payload as { workspaceId?: unknown }).workspaceId,
  });
  return next(envelope);
};

export default defineConfig({
  /** sync (awaited) | afterResponse (deferred) | queued (alias). */
  driver: "sync",
  /** Prefix applied to derived broadcast channels. */
  prefix: "helpdesk",
  /**
   * Extra listener/event folders beyond the default `src/app/{listeners,events}`;
   * empty here to avoid attaching the discovered listeners twice.
   */
  discover: [],
  /** Bus-wide middleware applied in array order to every `bus.emit`. */
  bus: { middleware: [logEvents] },
});
