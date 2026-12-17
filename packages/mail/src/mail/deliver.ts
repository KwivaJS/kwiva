// Mail delivery — pick the active transport, send, and wrap engine failures
// as a typed framework error. `deliverLater` defers delivery in-process until
// the M6 dispatcher honors it without a signature change.

import { KwivaError } from "@kwivajs/core";

import type { OutgoingMessage, Transport } from "../transports/transports";
import {
  getTransport,
  peekTransport,
  setTransport,
} from "../transports/transports";
import { createTransportFromConfig } from "../transports/registry";
import { buildOutgoingMessage } from "./message";
import type { DefineMailOptions } from "./types";

/** Use the explicit transport, else select one from config, else the default. */
function resolveTransport(transport?: Transport): Transport {
  if (transport !== undefined) return transport;
  const existing = peekTransport();
  if (existing !== undefined) return existing;
  const configured = createTransportFromConfig();
  if (configured !== undefined) {
    // Cache it so one configured transport (and its connection pool) is reused.
    setTransport(configured);
    return configured;
  }
  return getTransport();
}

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
  const active = resolveTransport(transport);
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
