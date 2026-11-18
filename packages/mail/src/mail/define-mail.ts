// defineMail — mailable factory (docs/framework/07-feature-catalog.md#definemail).
//
// The `const` declaration IS the mailable identity: `defineMail` takes no
// string name argument, and by convention the const name ends with `Mail`.
// Dispatch is `Mail.to(recipient).send(data)` over the `Transport` seam
// (`../transports/`); templates are plain string-returning functions — not
// JSX (`react` is sealed to ui/client, so the phase doc's JSX sketch is
// future; see `../templates/`).
//
// Envelope building (`buildOutgoingMessage`) and delivery (`deliver` /
// `deliverLater`) live in their own concern modules; this file wires the
// public mailable surface.

import { deliver, deliverLater } from "./deliver";
import type { DefineMailOptions, Mailable, PendingMail } from "./types";

export { getMailConfig, resetMailConfig, setMailConfig } from "./config";
export type { MailConfig } from "./config";
export type {
  DefineMailOptions,
  MailField,
  Mailable,
  PendingMail,
} from "./types";

/** Declare a mailable. The const name (ending in `Mail`) is its identity. */
export function defineMail<TRecipient, TData extends Record<string, unknown>>(
  options: DefineMailOptions<TRecipient, TData>
): Mailable<TRecipient, TData> {
  return {
    to: (recipient: TRecipient): PendingMail<TData> => ({
      send: (data: TData, transport) =>
        deliver(options, recipient, data, transport),
      queue: (data: TData, transport) =>
        deliver(options, recipient, data, transport),
      later: (delayMs: number, data: TData, transport) =>
        deliverLater(options, delayMs, recipient, data, transport),
    }),
    send: (recipient, data, transport) =>
      deliver(options, recipient, data, transport),
    queue: (recipient, data, transport) =>
      deliver(options, recipient, data, transport),
    later: (delayMs, recipient, data, transport) =>
      deliverLater(options, delayMs, recipient, data, transport),
  };
}
