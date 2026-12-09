// Events config — the process-wide `EventsConfig` (`src/config/events.ts`).

import type { EventsConfig } from "../event/define-event";

const DRIVERS: ReadonlySet<string> = new Set([
  "sync",
  "queued",
  "afterResponse",
]);

let eventsConfig: EventsConfig | undefined;

/** Set the process-wide events config (driver + broadcast prefix). */
export function setEventsConfig(config: EventsConfig): void {
  eventsConfig = config;
}

/** The process-wide events config, if set. */
export function getEventsConfig(): EventsConfig | undefined {
  return eventsConfig;
}

/** Clear the process-wide events config (test isolation). */
export function resetEventsConfig(): void {
  eventsConfig = undefined;
}

/** Validate an `events` config section; throws `TypeError` when malformed. */
export function validateEventsConfig(section: unknown): EventsConfig {
  if (
    typeof section !== "object" ||
    section === null ||
    Array.isArray(section)
  ) {
    throw new TypeError("events config must be an object");
  }
  const input = section as Record<string, unknown>;
  const config: EventsConfig = {};
  const driver = input["driver"];
  if (driver !== undefined) {
    if (typeof driver !== "string" || !DRIVERS.has(driver)) {
      throw new TypeError(
        `events.driver must be one of ${[...DRIVERS].join(", ")}`
      );
    }
    config.driver = driver as EventsConfig["driver"];
  }
  const prefix = input["prefix"];
  if (prefix !== undefined) {
    if (typeof prefix !== "string") {
      throw new TypeError("events.prefix must be a string");
    }
    config.prefix = prefix;
  }
  const discover = input["discover"];
  if (discover !== undefined) {
    if (typeof discover === "string") {
      config.discover = discover;
    } else if (
      Array.isArray(discover) &&
      discover.every((path) => typeof path === "string")
    ) {
      config.discover = discover as string[];
    } else {
      throw new TypeError(
        "events.discover must be a string or an array of strings"
      );
    }
  }
  const bus = input["bus"];
  if (bus !== undefined) {
    if (typeof bus !== "object" || bus === null || Array.isArray(bus)) {
      throw new TypeError("events.bus must be an object");
    }
    const middleware = (bus as Record<string, unknown>)["middleware"];
    if (middleware !== undefined) {
      if (
        !Array.isArray(middleware) ||
        !middleware.every((entry) => typeof entry === "function")
      ) {
        throw new TypeError(
          "events.bus.middleware must be an array of functions"
        );
      }
      config.bus = {
        middleware: middleware as NonNullable<
          EventsConfig["bus"]
        >["middleware"],
      };
    }
  }
  return config;
}
