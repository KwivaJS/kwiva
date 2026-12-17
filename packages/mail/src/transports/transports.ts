// Mail transports — the `Transport` seam every delivery backend plugs into,
// plus the bundled `MemoryTransport` (assertions) and `ConsoleTransport`
// (development). The process-wide default transport registry lives here.
//
// SMTP, SendGrid, Resend, and similar backends are documented future
// transports: each implements `Transport` in its own file in this folder, and
// no delivery engine may be imported outside it (engine seal, ADR-0009).

import { KwivaError } from "@kwivajs/core";

import type { Transport } from "./types";

export * from "./types";
export { MemoryTransport } from "./memory";
export { ConsoleTransport } from "./console";

let active: Transport | undefined;

/** Set the process-wide default transport used by `send` when none is passed. */
export function setTransport(transport: Transport): void {
  active = transport;
}

/** The process-wide default transport, or undefined when none is configured. */
export function peekTransport(): Transport | undefined {
  return active;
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

/** Clear the active transport only when it is the one being uninstalled. */
export function clearTransport(transport: Transport): void {
  if (active === transport) active = undefined;
}
