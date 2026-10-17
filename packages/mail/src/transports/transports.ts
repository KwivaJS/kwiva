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
  from?: string;
  cc?: string[];
  bcc?: string[];
  replyTo?: string;
  html?: string;
  tags?: string[];
  metadata?: Record<string, string>;
  attachments?: MailAttachment[];
}

/** A file attached to an outgoing message (path- or data-backed). */
export interface MailAttachment {
  filename: string;
  contentType?: string;
  data?: Uint8Array;
  path?: string;
}

/** Attachment factories (Laravel's `Attachment::fromPath/fromData`). */
export const Attachment = {
  /** Attach a file by path (`as` overrides the filename). */
  fromPath(
    path: string,
    options: { as?: string; mime?: string } = {}
  ): MailAttachment {
    const segments = path.split(/[\\/]/);
    return {
      filename: options.as ?? segments[segments.length - 1] ?? path,
      ...(options.mime !== undefined ? { contentType: options.mime } : {}),
      path,
    };
  },
  /** Attach in-memory bytes (strings are UTF-8 encoded). */
  fromData(
    data: Uint8Array | string,
    filename: string,
    mime?: string
  ): MailAttachment {
    return {
      filename,
      ...(mime !== undefined ? { contentType: mime } : {}),
      data: typeof data === "string" ? new TextEncoder().encode(data) : data,
    };
  },
};

/** A mail address: plain, or named (`{ address, name }`). */
export type Address = string | { address: string; name?: string };

/** Format one address (`Name <addr>` or bare). */
export function formatAddress(address: Address): string {
  if (typeof address === "string") return address;
  const name = address.name ?? "";
  return name === "" ? address.address : `${name} <${address.address}>`;
}

/** Format one or many addresses, dropping empties. */
export function formatAddresses(addresses: Address | Address[]): string[] {
  const list = Array.isArray(addresses) ? addresses : [addresses];
  return list.map(formatAddress).filter((entry) => entry.length > 0);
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
    this.sent.push({
      ...message,
      to: [...message.to],
      ...(message.cc !== undefined ? { cc: [...message.cc] } : {}),
      ...(message.bcc !== undefined ? { bcc: [...message.bcc] } : {}),
      ...(message.tags !== undefined ? { tags: [...message.tags] } : {}),
      ...(message.metadata !== undefined
        ? { metadata: { ...message.metadata } }
        : {}),
      ...(message.attachments !== undefined
        ? { attachments: message.attachments.map((file) => ({ ...file })) }
        : {}),
    });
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
    const attachments =
      message.attachments === undefined
        ? ""
        : ` attachments=${message.attachments
            .map((file) => file.filename)
            .join(",")}`;
    this.logger.info(
      `[mail] to=${message.to.join(",")} subject=${message.subject}${attachments}`,
      {
        to: message.to,
        subject: message.subject,
        body: message.body,
        ...(message.from !== undefined ? { from: message.from } : {}),
      }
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
