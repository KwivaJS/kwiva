// Mail delivery — pick the active transport, send, and wrap engine failures
// as a typed framework error. `deliverLater` defers delivery in-process until
// the M6 dispatcher honors it without a signature change.

import { KwivaError } from "@kwiva/core";

import type { OutgoingMessage, Transport } from "../transports/transports";
import { getTransport } from "../transports/transports";
import { buildOutgoingMessage } from "./message";
import type { DefineMailOptions } from "./types";

/** Build and deliver a mailable to one recipient. */
export async function deliver<
  TRecipient,
  TData extends Record<string, unknown>,
>(
  options: DefineMailOptions<TRecipient, TData>,
  recipient: TRecipient,
  data: TData,
  transport?: Transport
): Promise<OutgoingMessage> {
  const message = buildOutgoingMessage(options, recipient, data);
  const active = transport ?? getTransport();
  try {
    await active.send(message);
  } catch (err) {
    if (err instanceof KwivaError) throw err;
    throw new KwivaError("INTERNAL", `Mail transport "${active.name}" failed`, {
      cause: err,
    });
  }
  return message;
}

/** Deliver after `delayMs` (non-blocking; waits in-process until M6). */
export function deliverLater<TRecipient, TData extends Record<string, unknown>>(
  options: DefineMailOptions<TRecipient, TData>,
  delayMs: number,
  recipient: TRecipient,
  data: TData,
  transport?: Transport
): Promise<OutgoingMessage> {
  return new Promise<OutgoingMessage>((resolve, reject) => {
    setTimeout(
      () => {
        deliver(options, recipient, data, transport).then(resolve, reject);
      },
      Math.max(0, delayMs)
    );
  });
}
