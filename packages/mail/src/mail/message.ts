// Outgoing-message building — resolve a mailable's fields against data into
// the `OutgoingMessage` a transport sends. Validation of recipients happens
// here so both direct and queued delivery share one envelope shape.

import { ValidationError } from "@kwivajs/core";

import type { OutgoingMessage } from "../transports/transports";
import {
  formatAddress,
  formatAddresses,
  sanitizeHeader,
} from "../transports/transports";
import { renderMarkdown } from "../templates/markdown";
import { getMailConfig } from "./config";
import type { DefineMailOptions, MailField } from "./types";

/** Resolve a `MailField`: call it when it is a function, else return it. */
export function resolveField<TData extends Record<string, unknown>, V>(
  value: MailField<TData, V> | undefined,
  data: TData
): V | undefined {
  if (value === undefined) return undefined;
  return typeof value === "function"
    ? (value as (data: TData) => V)(data)
    : value;
}

/** Build the outgoing message for one recipient (throws on no recipients). */
export function buildOutgoingMessage<
  TRecipient,
  TData extends Record<string, unknown>,
>(
  options: DefineMailOptions<TRecipient, TData>,
  recipient: TRecipient,
  data: TData
): OutgoingMessage {
  const to = formatAddresses(options.to(recipient));
  if (to.length === 0) {
    throw new ValidationError(
      "Mail has no recipients: `to` resolved to an empty address."
    );
  }
  const subject = sanitizeHeader(
    typeof options.subject === "function"
      ? options.subject(data)
      : options.subject
  );
  const from =
    options.from !== undefined
      ? formatAddress(options.from)
      : getMailConfig()?.from === undefined
        ? undefined
        : sanitizeHeader(getMailConfig()?.from ?? "");
  const html = resolveField(options.html, data);
  const markdown = resolveField(options.markdown, data);
  const tags = resolveField(options.tags, data);
  const metadata = resolveField(options.metadata, data);
  const attachments = resolveField(options.attachments, data);
  const renderedHtml =
    html ??
    (markdown !== undefined ? renderMarkdown(markdown, data) : undefined);
  return {
    to,
    subject,
    body: resolveField(options.text, data) ?? options.render(data),
    ...(from !== undefined ? { from } : {}),
    ...(options.cc !== undefined ? { cc: formatAddresses(options.cc) } : {}),
    ...(options.bcc !== undefined ? { bcc: formatAddresses(options.bcc) } : {}),
    ...(options.replyTo !== undefined
      ? { replyTo: formatAddress(options.replyTo) }
      : {}),
    ...(renderedHtml !== undefined ? { html: renderedHtml } : {}),
    ...(tags !== undefined ? { tags } : {}),
    ...(metadata !== undefined ? { metadata } : {}),
    ...(attachments !== undefined ? { attachments } : {}),
  };
}
