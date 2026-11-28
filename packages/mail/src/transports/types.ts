// Mail transport seam + address/attachment helpers.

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

/** Internal transport definition; adapters are selected by `src/config/mail.ts`. */
export interface MailTransportDefinition {
  /** Provider identity, e.g. `resend` or `smtp`. */
  readonly name: string;
  /** Create a transport instance from the definition. */
  create(): Transport;
}

/** Normalize a provider definition for the internal transport registry. */
export function createMailTransportDefinition(
  definition: MailTransportDefinition
): MailTransportDefinition {
  return definition;
}
