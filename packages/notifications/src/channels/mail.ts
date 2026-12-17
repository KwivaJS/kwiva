// Mail channel — turn a notification's `mail` builder into a mailable and
// send it through @kwivajs/mail's transport seam.
//
// The mailable is built with the framework's own `defineMail`, so envelope
// rules (header sanitizing, HTML alternative, typed transport errors) stay in
// one place. Recipient: the content's `to`, else `notifiable.email`.

import { ValidationError } from "@kwivajs/core";
import { defineMail, getTransport } from "@kwivajs/mail";
import type { OutgoingMessage, Transport } from "@kwivajs/mail";

import type { NotificationDeliveryContext } from "../delivery/context";
import type { Notifiable, NotificationDefinition } from "../notification/types";

/** Deliver the mail channel; `undefined` when the notification has no builder. */
export async function deliverMail<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(
  notification: NotificationDefinition<TData>,
  notifiable: Notifiable,
  data: TData,
  context: NotificationDeliveryContext
): Promise<OutgoingMessage | undefined> {
  const build = notification.mail;
  if (build === undefined) return undefined;
  const content = build(data, notifiable);
  const recipient = content.to ?? notifiable.email;
  if (recipient === undefined || recipient.trim() === "") {
    throw new ValidationError(
      "Mail notification requires a recipient: set `to` or `notifiable.email`"
    );
  }
  const transport: Transport = context.mail ?? getTransport();
  const mailable = defineMail<Notifiable, TData>({
    to: () => recipient,
    subject: content.subject,
    render: content.render,
    ...(content.html === undefined ? {} : { html: content.html }),
  });
  return mailable.to(notifiable).send(data, transport);
}
