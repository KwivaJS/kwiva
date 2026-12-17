// @kwivajs/mail-resend — Resend transport sealed in this package.
// App code imports only @kwivajs/*; the `resend` engine never escapes.
//
// The adapter registers itself on import, so `src/config/mail.ts` selects it
// by name (`transport: "resend"`) and no bootstrap installer is needed.

import {
  registerMailTransport,
  type MailConfig,
  type OutgoingMessage,
  type Transport,
} from "@kwivajs/mail";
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

/** Read the API key through `mail.env.apiKey`, then `RESEND_API_KEY`. */
function resolveApiKey(config: MailConfig | undefined): string {
  const ref = config?.env?.["apiKey"];
  const fromRef = ref === undefined ? undefined : process.env[ref];
  return fromRef ?? process.env["RESEND_API_KEY"] ?? "";
}

// `mail.transport: "resend"` resolves this definition at boot; the env ref
// (or RESEND_API_KEY) supplies the secret and `mail.from` the default sender.
registerMailTransport({
  name: "resend",
  create: (config) => {
    const apiKey = resolveApiKey(config);
    if (apiKey === "") {
      throw new Error(
        "Resend transport requires an API key (mail.env.apiKey or RESEND_API_KEY)"
      );
    }
    return new ResendTransport({
      apiKey,
      ...(config?.from === undefined ? {} : { from: config.from }),
    });
  },
});
