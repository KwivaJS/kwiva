// Development transport: logs the message through the framework logger.

import type { Logger } from "@kwivajs/core";
import { createLogger } from "@kwivajs/core";

import type { OutgoingMessage, Transport } from "./types";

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
