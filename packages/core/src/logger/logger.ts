// Structured logger — the framework Logger interface backed by evlog
// (ADR-0004). evlog is sealed behind @kwivajs/core.
//
// The framework Logger is per-call: `info`/`warn`/`error` emit one structured
// event each, with bindings from `child()` merged in. Each call creates a fresh
// evlog logger (evlog wide events are single-emit) seeded with the accumulated
// bindings.

import { createLogger as createEvlogLogger } from "evlog";

export interface Logger {
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
  error(message: string, data?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): Logger;
}

export interface LoggerOptions {
  level?: "debug" | "info" | "warn" | "error";
}

const ORDER: Record<NonNullable<LoggerOptions["level"]>, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

function makeLogger(
  bindings: Record<string, unknown>,
  minLevel: number
): Logger {
  const emit = (
    level: "info" | "warn" | "error",
    message: string,
    data?: Record<string, unknown>
  ): void => {
    if (ORDER[level] < minLevel) return;
    const log = createEvlogLogger({ ...bindings });
    if (level === "error") log.error(message, data);
    else if (level === "warn") log.warn(message, data);
    else log.info(message, data);
    log.emit();
  };
  return {
    info: (message, data) => emit("info", message, data),
    warn: (message, data) => emit("warn", message, data),
    error: (message, data) => emit("error", message, data),
    child: (extra) => makeLogger({ ...bindings, ...extra }, minLevel),
  };
}

/** Create an app-scoped logger (evlog-backed, ADR-0004). */
export function createLogger(options: LoggerOptions = {}): Logger {
  return makeLogger({}, ORDER[options.level ?? "info"]);
}

/** Create a request-scoped logger with a request id binding. */
export function createContextLogger(requestId: string): Logger {
  return createLogger().child({ requestId });
}
