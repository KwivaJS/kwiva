// Mail transports — the `Transport` seam every delivery backend plugs into.
//
// `MemoryTransport` (assertion-friendly) and `ConsoleTransport`
// (development-friendly, framework-logger-backed per the logging rule) ship in
// M7. SMTP, SendGrid, Resend, and similar backends are documented future
// transports: each implements `Transport` in its own file here, and no
// delivery engine may be imported outside this folder (engine seal, ADR-0009).

import { KwivaError } from "@kwiva/core";
import type { Logger } from "@kwiva/core";
import { createLogger } from "@kwiva/core";

/** A rendered mail ready for (or just passed to) a transport. */
export interface OutgoingMessage {
  to: string[];
  subject: string;
  body: string;
}

/** Delivery backend. Throw on failure — `defineMail` wraps it typed. */
export interface Transport {
  readonly name: string;
  send(message: OutgoingMessage): void | Promise<void>;
}

/** In-memory transport: records every message for assertions. */
export class MemoryTransport implements Transport {
  readonly name = "memory";
  readonly sent: OutgoingMessage[] = [];

  send(message: OutgoingMessage): void {
    this.sent.push({ ...message, to: [...message.to] });
  }

  clear(): void {
    this.sent.length = 0;
  }
}

/** Development transport: logs the message through the framework logger. */
export class ConsoleTransport implements Transport {
  readonly name = "console";
  private readonly logger: Logger;

  constructor(logger?: Logger) {
    this.logger = logger ?? createLogger();
  }

  send(message: OutgoingMessage): void {
    this.logger.info(
      `[mail] to=${message.to.join(",")} subject=${message.subject}`,
      { to: message.to, subject: message.subject, body: message.body }
    );
  }
}

let active: Transport | undefined;

/** Set the process-wide default transport used by `send` when none is passed. */
export function setTransport(transport: Transport): void {
  active = transport;
}

/** The process-wide default transport. Throws when none is configured. */
export function getTransport(): Transport {
  if (active === undefined) {
    throw new KwivaError(
      "INTERNAL",
      "No mail transport configured — call setTransport() or pass a transport to send()."
    );
  }
  return active;
}

/** Clear the process-wide default transport (test isolation). */
export function resetTransport(): void {
  active = undefined;
}
