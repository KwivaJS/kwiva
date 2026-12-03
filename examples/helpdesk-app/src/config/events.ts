import { createLogger, defineConfig, env } from "@kwiva/core";
import type { EventBusMiddleware } from "@kwiva/events";

// `events` — owned by @kwiva/events (EventsConfig). EVENTS_* overrides apply.
// `sync` makes event→mail/activity/cache side effects observable in tests;
// `afterResponse` (or `queued`) opts into bus-level deferred delivery.
const E = env();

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
  driver: E.EVENTS_DRIVER || "sync",
  /** Prefix applied to derived broadcast channels. */
  prefix: E.EVENTS_PREFIX || "helpdesk",
  /**
   * Extra listener/event folders beyond the default `src/app/{listeners,events}`;
   * empty to avoid attaching discovered listeners twice.
   */
  discover: [],
  /** Bus-wide middleware applied in array order to every `bus.emit`. */
  bus: { middleware: [logEvents] },
});
