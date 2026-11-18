// Mailable types — the `defineMail` option/return contract.

import type {
  Address,
  MailAttachment,
  OutgoingMessage,
  Transport,
} from "../transports/transports";

/** A static value or a data-derived one. */
export type MailField<TData extends Record<string, unknown>, V> =
  V | ((data: TData) => V);

/** Options accepted by `defineMail`. */
export interface DefineMailOptions<
  TRecipient,
  TData extends Record<string, unknown>,
> {
  /** Resolve the recipient(s) from the `to()` argument. */
  to: (recipient: TRecipient) => Address | Address[];
  /** Sender (defaults to `MailConfig.from` when omitted). */
  from?: Address;
  /** Carbon-copy recipients. */
  cc?: Address | Address[];
  /** Blind carbon-copy recipients. */
  bcc?: Address | Address[];
  /** Reply-to address. */
  replyTo?: Address;
  /** Fixed subject or derived from the mail data. */
  subject: string | ((data: TData) => string);
  /** Render the text body as a string (see `../templates/` for helpers). */
  render: (data: TData) => string;
  /** HTML alternative (defaults to the markdown render, if configured). */
  html?: MailField<TData, string>;
  /** Markdown source rendered to the HTML alternative (see `../templates/`). */
  markdown?: MailField<TData, string>;
  /** Text alternative (defaults to `render`). */
  text?: MailField<TData, string>;
  /** Tags for provider-side categorization (e.g. SES/Postmark). */
  tags?: MailField<TData, string[]>;
  /** Provider metadata key-values. */
  metadata?: MailField<TData, Record<string, string>>;
  /** Files attached to the message. */
  attachments?: MailField<TData, MailAttachment[]>;
}

/** A mailable bound to one recipient, ready to send. */
export interface PendingMail<TData extends Record<string, unknown>> {
  send(data: TData, transport?: Transport): Promise<OutgoingMessage>;
  /**
   * Queue for background delivery (Laravel `queue`). Declarative until M6:
   * delivers in-process today; the jobs dispatcher honors it later without
   * a signature change.
   */
  queue(data: TData, transport?: Transport): Promise<OutgoingMessage>;
  /**
   * Deliver after `delayMs` (Laravel `later`). Declarative until M6:
   * waits in-process today; the jobs dispatcher honors it later.
   */
  later(
    delayMs: number,
    data: TData,
    transport?: Transport
  ): Promise<OutgoingMessage>;
}

/** A mailable declared by `defineMail` — the const reference is its identity. */
export interface Mailable<TRecipient, TData extends Record<string, unknown>> {
  to(recipient: TRecipient): PendingMail<TData>;
  send(
    recipient: TRecipient,
    data: TData,
    transport?: Transport
  ): Promise<OutgoingMessage>;
  queue(
    recipient: TRecipient,
    data: TData,
    transport?: Transport
  ): Promise<OutgoingMessage>;
  later(
    delayMs: number,
    recipient: TRecipient,
    data: TData,
    transport?: Transport
  ): Promise<OutgoingMessage>;
}
