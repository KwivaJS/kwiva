// In-memory transport: records every message for assertions.

import type { OutgoingMessage, Transport } from "./types";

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
