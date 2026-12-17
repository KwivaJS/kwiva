// Mail transport seam + address/attachment helpers.

import type { MailConfig } from "../mail/config";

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

/** Strip CR/LF (header injection) and trim to a single header line. */
export function sanitizeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

// RFC 5322 phrase atoms plus spaces: safe to emit unquoted. Anything else
// (commas, quotes, angle brackets, colons, semicolons, …) needs quoting.
const SAFE_PHRASE = /^[A-Za-z0-9 !#$%&'*+\-/=?^_`{|}~]+$/;

function formatDisplayName(name: string): string {
  const clean = sanitizeHeader(name);
  if (clean === "") return "";
  if (SAFE_PHRASE.test(clean)) return clean;
  return `"${clean.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Format one address (`"Name" <addr>` or bare), RFC-safe and CR/LF-free. */
export function formatAddress(address: Address): string {
  if (typeof address === "string") return sanitizeHeader(address);
  const email = sanitizeHeader(address.address);
  if (email === "") return "";
  const name = formatDisplayName(address.name ?? "");
  return name === "" ? email : `${name} <${email}>`;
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
  /**
   * Create a transport instance. Receives the applied `MailConfig` so an
   * adapter can read its env refs and default sender without a bootstrap
   * installer.
   */
  create(config?: MailConfig): Transport;
}

/** Normalize a provider definition for the internal transport registry. */
export function createMailTransportDefinition(
  definition: MailTransportDefinition
): MailTransportDefinition {
  return definition;
}
