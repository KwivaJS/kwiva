// @kwiva/mail-resend — Resend transport sealed in this package.
// App code imports only @kwiva/*; the `resend` engine never escapes.

import {
  defineMailTransport,
  registerMailTransport,
  setTransport,
  unregisterMailTransport,
  type MailTransportDefinition,
  type OutgoingMessage,
  type Transport,
} from "@kwiva/mail";
import { Resend } from "resend";

export interface ResendTransportOptions {
  /** Resend API key. Prefer an environment-provided value. */
  readonly apiKey: string;
  /** Default From address when a mailable does not set one. */
  readonly from?: string;
  /** Optional Resend API base URL (tests/proxies). */
  readonly baseUrl?: string;
}

/** Resend-backed Kwiva mail transport. */
export class ResendTransport implements Transport {
  readonly name = "resend";
  private readonly client: Resend;

  constructor(private readonly options: ResendTransportOptions) {
    this.client = new Resend(
      options.apiKey,
      options.baseUrl === undefined ? undefined : { baseUrl: options.baseUrl }
    );
  }

  async send(message: OutgoingMessage): Promise<void> {
    const from = message.from ?? this.options.from;
    if (from === undefined || from === "") {
      throw new Error("Resend transport requires a From address");
    }

    const attachments = message.attachments?.map((attachment) => {
      if (attachment.data === undefined) {
        throw new Error(
          "Resend transport only supports data attachments; use Attachment.fromData()"
        );
      }
      return {
        filename: attachment.filename,
        content: attachment.data,
        ...(attachment.contentType === undefined
          ? {}
          : { contentType: attachment.contentType }),
      };
    });

    const result = await this.client.emails.send({
      from,
      to: message.to,
      subject: message.subject,
      text: message.body ?? "",
      ...(message.html === undefined ? {} : { html: message.html }),
      ...(message.cc === undefined ? {} : { cc: message.cc }),
      ...(message.bcc === undefined ? {} : { bcc: message.bcc }),
      ...(message.replyTo === undefined ? {} : { replyTo: message.replyTo }),
      ...(attachments === undefined ? {} : { attachments }),
      ...(message.tags === undefined
        ? {}
        : {
            tags: message.tags.map((tag) => ({ name: tag, value: tag })),
          }),
      ...(message.metadata === undefined ? {} : { headers: message.metadata }),
    });

    if (result.error !== null && result.error !== undefined) {
      throw new Error(`Resend delivery failed: ${result.error.message}`);
    }
  }
}

/** Define a Resend transport (ADR-0009 `defineX` contract). */
export function defineResendTransport(
  options: ResendTransportOptions
): MailTransportDefinition {
  return defineMailTransport({
    name: "resend",
    create: () => new ResendTransport(options),
  });
}

/** Register and select Resend as the active transport; returns an uninstaller. */
export function installResendTransport(
  options: ResendTransportOptions
): () => void {
  registerMailTransport(defineResendTransport(options));
  setTransport(new ResendTransport(options));
  return () => {
    unregisterMailTransport("resend");
  };
}
