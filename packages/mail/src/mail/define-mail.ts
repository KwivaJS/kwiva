// defineMail — mailable factory (docs/framework/07-feature-catalog.md#definemail).
//
// The `const` declaration IS the mailable identity: `defineMail` takes no
// string name argument, and by convention the const name ends with `Mail`.
// Dispatch is `Mail.to(recipient).send(data)` over the `Transport` seam
// (`../transports/`); templates are plain string-returning functions — not
// JSX (`react` is sealed to ui/client, so the phase doc's JSX sketch is
// future; see `../templates/`).

import { KwivaError, ValidationError } from "@kwiva/core";

import type {
  Address,
  MailAttachment,
  OutgoingMessage,
  Transport,
} from "../transports/transports";
import {
  formatAddress,
  formatAddresses,
  getTransport,
} from "../transports/transports";
import { renderMarkdown } from "../templates/markdown";

/** A static value or a data-derived one. */
export type MailField<TData extends Record<string, unknown>, V> =
  V | ((data: TData) => V);

function resolveField<TData extends Record<string, unknown>, V>(
  value: MailField<TData, V> | undefined,
  data: TData
): V | undefined {
  if (value === undefined) return undefined;
  return typeof value === "function"
    ? (value as (data: TData) => V)(data)
    : value;
}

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

/**
 * Future `src/config/mail.ts` section type (ADR-0013). Not wired into
 * `loadConfig` in M7 — transport selection from config ships later.
 * SMTP/SendGrid/Resend are documented future transports (interface only).
 */
export interface MailConfig {
  transport?: "memory" | "console" | "smtp" | "sendgrid" | "resend";
  from?: string;
}

let mailConfig: MailConfig | undefined;

/** Set the process-wide mail config (`from` is the default sender). */
export function setMailConfig(config: MailConfig): void {
  mailConfig = config;
}

/** The process-wide mail config, if set. */
export function getMailConfig(): MailConfig | undefined {
  return mailConfig;
}

/** Clear the process-wide mail config (test isolation). */
export function resetMailConfig(): void {
  mailConfig = undefined;
}

/** Declare a mailable. The const name (ending in `Mail`) is its identity. */
export function defineMail<TRecipient, TData extends Record<string, unknown>>(
  options: DefineMailOptions<TRecipient, TData>
): Mailable<TRecipient, TData> {
  async function deliver(
    recipient: TRecipient,
    data: TData,
    transport?: Transport
  ): Promise<OutgoingMessage> {
    const to = formatAddresses(options.to(recipient));
    if (to.length === 0) {
      throw new ValidationError(
        "Mail has no recipients: `to` resolved to an empty address."
      );
    }
    const subject =
      typeof options.subject === "function"
        ? options.subject(data)
        : options.subject;
    const from =
      options.from !== undefined
        ? formatAddress(options.from)
        : mailConfig?.from;
    const html = resolveField(options.html, data);
    const markdown = resolveField(options.markdown, data);
    const tags = resolveField(options.tags, data);
    const metadata = resolveField(options.metadata, data);
    const attachments = resolveField(options.attachments, data);
    const renderedHtml =
      html ??
      (markdown !== undefined ? renderMarkdown(markdown, data) : undefined);
    const message: OutgoingMessage = {
      to,
      subject,
      body: resolveField(options.text, data) ?? options.render(data),
      ...(from !== undefined ? { from } : {}),
      ...(options.cc !== undefined ? { cc: formatAddresses(options.cc) } : {}),
      ...(options.bcc !== undefined
        ? { bcc: formatAddresses(options.bcc) }
        : {}),
      ...(options.replyTo !== undefined
        ? { replyTo: formatAddress(options.replyTo) }
        : {}),
      ...(renderedHtml !== undefined ? { html: renderedHtml } : {}),
      ...(tags !== undefined ? { tags } : {}),
      ...(metadata !== undefined ? { metadata } : {}),
      ...(attachments !== undefined ? { attachments } : {}),
    };
    const active = transport ?? getTransport();
    try {
      await active.send(message);
    } catch (err) {
      if (err instanceof KwivaError) throw err;
      throw new KwivaError(
        "INTERNAL",
        `Mail transport "${active.name}" failed`,
        {
          cause: err,
        }
      );
    }
    return message;
  }

  function deliverLater(
    delayMs: number,
    recipient: TRecipient,
    data: TData,
    transport?: Transport
  ): Promise<OutgoingMessage> {
    return new Promise<OutgoingMessage>((resolve, reject) => {
      setTimeout(
        () => {
          deliver(recipient, data, transport).then(resolve, reject);
        },
        Math.max(0, delayMs)
      );
    });
  }

  return {
    to: (recipient: TRecipient): PendingMail<TData> => ({
      send: (data: TData, transport?: Transport): Promise<OutgoingMessage> =>
        deliver(recipient, data, transport),
      queue: (data: TData, transport?: Transport): Promise<OutgoingMessage> =>
        deliver(recipient, data, transport),
      later: (
        delayMs: number,
        data: TData,
        transport?: Transport
      ): Promise<OutgoingMessage> =>
        deliverLater(delayMs, recipient, data, transport),
    }),
    send: (
      recipient: TRecipient,
      data: TData,
      transport?: Transport
    ): Promise<OutgoingMessage> => deliver(recipient, data, transport),
    queue: (
      recipient: TRecipient,
      data: TData,
      transport?: Transport
    ): Promise<OutgoingMessage> => deliver(recipient, data, transport),
    later: (
      delayMs: number,
      recipient: TRecipient,
      data: TData,
      transport?: Transport
    ): Promise<OutgoingMessage> =>
      deliverLater(delayMs, recipient, data, transport),
  };
}
