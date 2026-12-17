// Typed notification errors.
//
// `NotificationDeliveryError` keeps the channel and a machine-readable reason
// so callers (and queued retries) can tell "nothing is wired" from "the
// backend rejected it" without parsing messages. It is a `KwivaError`, so the
// framework's HTTP error mapping and `instanceof` checks keep working.

import { KwivaError } from "@kwivajs/core";
import type { KwivaErrorOptions } from "@kwivajs/core";

import type { NotificationChannelName } from "../notification/types";

/** Why a channel delivery failed. */
export type NotificationFailureReason = "missing-context" | "delivery-failed";

/** A notification channel could not deliver. */
export class NotificationDeliveryError extends KwivaError {
  readonly channel: NotificationChannelName;
  readonly reason: NotificationFailureReason;

  constructor(
    channel: NotificationChannelName,
    reason: NotificationFailureReason,
    message: string,
    options: KwivaErrorOptions = {}
  ) {
    super("INTERNAL", message, options);
    this.name = "NotificationDeliveryError";
    this.channel = channel;
    this.reason = reason;
  }
}
