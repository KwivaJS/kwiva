// SMTP transport — Nodemailer sealed in @kwivajs/mail.
// Node/Bun and Neon Functions only; not usable in Cloudflare Workers.

import nodemailer, { type Transporter } from "nodemailer";

import { registerMailTransport, unregisterMailTransport } from "./registry";
import { clearTransport, setTransport } from "./transports";
import type { OutgoingMessage, Transport } from "./types";

export interface SmtpTransportOptions {
  /** SMTP host. */
  readonly host: string;
  /** SMTP port (default 587). */
  readonly port?: number;
  /** Use implicit TLS (default false). */
  readonly secure?: boolean;
  /** Optional SMTP credentials. */
  readonly auth?: { readonly user: string; readonly pass: string };
  /** Default From address when a mailable does not set one. */
  readonly from?: string;
  /** Reuse a connection pool (default false). */
  readonly pool?: boolean;
  /** Maximum pooled connections. */
  readonly maxConnections?: number;
  /** Disable opportunistic STARTTLS (plaintext; development only). */
  readonly disableStartTls?: boolean;
  /** TLS verification options. */
  readonly tls?: { readonly rejectUnauthorized?: boolean };
  /** Require STARTTLS upgrade. */
  readonly requireTLS?: boolean;
}

/** Nodemailer-backed Kwiva mail transport. */
export class SmtpTransport implements Transport {
  readonly name = "smtp";
  private readonly transporter: Transporter;

  constructor(private readonly options: SmtpTransportOptions) {
    this.transporter = nodemailer.createTransport({
      host: options.host,
      port: options.port ?? 587,
      secure: options.secure ?? false,
      ...(options.auth === undefined ? {} : { auth: options.auth }),
      ...(options.pool === undefined ? {} : { pool: options.pool }),
      ...(options.maxConnections === undefined
        ? {}
        : { maxConnections: options.maxConnections }),
      ...(options.disableStartTls === true ? { ignoreTLS: true } : {}),
      ...(options.tls === undefined ? {} : { tls: { ...options.tls } }),
      ...(options.requireTLS === undefined
        ? {}
        : { requireTLS: options.requireTLS }),
    });
  }

  /** Close pooled connections (Nodemailer's transporter). */
  close(): void {
    this.transporter.close();
  }

  async send(message: OutgoingMessage): Promise<void> {
    const from = message.from ?? this.options.from;
    if (from === undefined || from === "") {
      throw new Error("SMTP transport requires a From address");
    }

    const attachments = await Promise.all(
      (message.attachments ?? []).map(async (attachment) => {
        const content =
          attachment.data !== undefined
            ? Buffer.from(attachment.data)
            : attachment.path !== undefined
              ? Buffer.from(await Bun.file(attachment.path).arrayBuffer())
              : null;
        if (content === null) {
          throw new Error(
            `SMTP attachment "${attachment.filename}" has no data or path`
          );
        }
        return {
          filename: attachment.filename,
          content,
          ...(attachment.contentType === undefined
            ? {}
            : { contentType: attachment.contentType }),
        };
      })
    );

    await this.transporter.sendMail({
      from,
      to: message.to,
      subject: message.subject,
      ...(message.body === undefined ? {} : { text: message.body }),
      ...(message.html === undefined ? {} : { html: message.html }),
      ...(message.cc === undefined ? {} : { cc: message.cc }),
      ...(message.bcc === undefined ? {} : { bcc: message.bcc }),
      ...(message.replyTo === undefined ? {} : { replyTo: message.replyTo }),
      ...(attachments.length === 0 ? {} : { attachments }),
      ...(message.tags === undefined ? {} : { tags: message.tags }),
      ...(message.metadata === undefined ? {} : { headers: message.metadata }),
    });
  }
}

/** Register and select SMTP as the active transport; returns an uninstaller. */
export function installSmtpTransport(
  options: SmtpTransportOptions
): () => void {
  const transport = new SmtpTransport(options);
  registerMailTransport({
    name: "smtp",
    create: () => transport,
  });
  setTransport(transport);
  return () => {
    unregisterMailTransport("smtp");
    clearTransport(transport);
    transport.close();
  };
}
