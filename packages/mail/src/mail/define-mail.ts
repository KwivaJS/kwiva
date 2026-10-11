// defineMail — mailable factory (docs/framework/07-feature-catalog.md#definemail).
//
// The `const` declaration IS the mailable identity: `defineMail` takes no
// string name argument, and by convention the const name ends with `Mail`.
// Dispatch is `Mail.to(recipient).send(data)` over the `Transport` seam
// (`../transports/`); templates are plain string-returning functions — not
// JSX (`react` is sealed to ui/client, so the phase doc's JSX sketch is
// future; see `../templates/`).

import { KwivaError, ValidationError } from "@kwiva/core";

import type { OutgoingMessage, Transport } from "../transports/transports";
import { getTransport } from "../transports/transports";

/** Options accepted by `defineMail`. */
export interface DefineMailOptions<
  TRecipient,
  TData extends Record<string, unknown>,
> {
  /** Resolve the recipient(s) from the `to()` argument. */
  to: (recipient: TRecipient) => string | string[];
  /** Fixed subject or derived from the mail data. */
  subject: string | ((data: TData) => string);
  /** Render the body as a string (see `../templates/` for helpers). */
  render: (data: TData) => string;
}

/** A mailable bound to one recipient, ready to send. */
export interface PendingMail<TData extends Record<string, unknown>> {
  send(data: TData, transport?: Transport): Promise<OutgoingMessage>;
}

/** A mailable declared by `defineMail` — the const reference is its identity. */
export interface Mailable<TRecipient, TData extends Record<string, unknown>> {
  to(recipient: TRecipient): PendingMail<TData>;
  send(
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

/** Declare a mailable. The const name (ending in `Mail`) is its identity. */
export function defineMail<TRecipient, TData extends Record<string, unknown>>(
  options: DefineMailOptions<TRecipient, TData>
): Mailable<TRecipient, TData> {
  async function deliver(
    recipient: TRecipient,
    data: TData,
    transport?: Transport
  ): Promise<OutgoingMessage> {
    const resolved = options.to(recipient);
    const to = (Array.isArray(resolved) ? resolved : [resolved]).filter(
      (address) => address.length > 0
    );
    if (to.length === 0) {
      throw new ValidationError(
        "Mail has no recipients: `to` resolved to an empty address."
      );
    }
    const subject =
      typeof options.subject === "function"
        ? options.subject(data)
        : options.subject;
    const message: OutgoingMessage = {
      to,
      subject,
      body: options.render(data),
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

  return {
    to: (recipient: TRecipient): PendingMail<TData> => ({
      send: (data: TData, transport?: Transport): Promise<OutgoingMessage> =>
        deliver(recipient, data, transport),
    }),
    send: (
      recipient: TRecipient,
      data: TData,
      transport?: Transport
    ): Promise<OutgoingMessage> => deliver(recipient, data, transport),
  };
}
