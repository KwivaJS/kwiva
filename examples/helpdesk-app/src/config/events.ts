import { createLogger, defineConfig, env } from "@kwivajs/core";
import type { EventBusMiddleware } from "@kwivajs/events";

// `events` — owned by @kwivajs/events (EventsConfig). EVENTS_* overrides apply.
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
  driver: env("EVENTS_DRIVER", "sync"),
  /** Prefix applied to derived broadcast channels. */
  prefix: env("EVENTS_PREFIX", "helpdesk"),
  /**
   * Extra listener/event folders beyond the default `src/app/{listeners,events}`;
   * empty to avoid attaching discovered listeners twice.
   */
  discover: [],
  /** Bus-wide middleware applied in array order to every `bus.emit`. */
  bus: { middleware: [logEvents] },
});
