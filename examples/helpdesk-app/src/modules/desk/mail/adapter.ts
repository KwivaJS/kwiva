// Internal adapter helper — map one mailable's data shape onto another while
// delegating every dispatch method to the underlying mailable. This keeps a
// single template (the `Ticket*Mail` in this folder) and a single escaping
// boundary (`mailData` in `html.ts`).
//
// The Desk* mailables below take app-level wire types (`TicketView`); they do
// not own HTML. They translate into the notice shapes the shared templates
// render and forward `to` / `send` / `queue` / `later` unchanged.

import type { Mailable } from "@kwivajs/mail";

/** Build a mailable over `TFrom` that delegates to a mailable over `TTo`. */
export function mapMail<
  TRecipient,
  TFrom extends Record<string, unknown>,
  TTo extends Record<string, unknown>,
>(
  mail: Mailable<TRecipient, TTo>,
  map: (data: TFrom) => TTo
): Mailable<TRecipient, TFrom> {
  return {
    to: (recipient) => ({
      send: (data, transport) => mail.to(recipient).send(map(data), transport),
      queue: (data, transport) =>
        mail.to(recipient).queue(map(data), transport),
      later: (delayMs, data, transport) =>
        mail.to(recipient).later(delayMs, map(data), transport),
    }),
    send: (recipient, data, transport) =>
      mail.send(recipient, map(data), transport),
    queue: (recipient, data, transport) =>
      mail.queue(recipient, map(data), transport),
    later: (delayMs, recipient, data, transport) =>
      mail.later(delayMs, recipient, map(data), transport),
  };
}
