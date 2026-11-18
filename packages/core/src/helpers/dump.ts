// `dump()` / `dd()` — Laravel-style debugging output routed through the
// framework logger (AGENTS.md: no ad-hoc console logging in runtime code).
//
// Documented deviation: PHP's `dd` terminates the process; Kwiva's `dd`
// throws `DumpError` (code INTERNAL) so the HTTP layer can render a response
// and test suites can assert on the dump.

import { KwivaError } from "../errors";
import { createLogger } from "../logger";

export class DumpError extends KwivaError {
  readonly dumped: unknown[];

  constructor(values: unknown[]) {
    super("INTERNAL", "Execution stopped by dd()");
    this.name = "DumpError";
    this.dumped = values;
  }
}

/** Log one or more values at info level and return them unchanged. */
export function dump<T extends unknown[]>(...values: T): T {
  createLogger().info("dump", { values });
  return values;
}

/** Dump values, then throw `DumpError` carrying them. */
export function dd(...values: unknown[]): never {
  dump(...values);
  throw new DumpError(values);
}

/** Log an informational message through the framework logger. */
export function info(message: string, data?: Record<string, unknown>): void {
  createLogger().info(message, data);
}

/** The app logger, for `logger("message", data)`-style calls. */
export function logger(message: string, data?: Record<string, unknown>): void {
  info(message, data);
}
