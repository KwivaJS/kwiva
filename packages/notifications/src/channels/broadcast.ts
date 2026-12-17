// Broadcast channel — push a notification to a WS topic.
//
// The default sink broadcasts through @kwivajs/http's hub and, when the content
// names an `event` already registered on the @kwivajs/events bus, emits that
// event too (events stay the business signal; the hub is the transport). An
// injected broadcaster replaces both.

import { eventBus } from "@kwivajs/events";
import { broadcast as broadcastToHub } from "@kwivajs/http";

import type {
  BroadcastMessage,
  NotificationDeliveryContext,
} from "../delivery/context";
import type {
  BroadcastNotificationContent,
  Notifiable,
  NotificationDefinition,
} from "../notification/types";

function toMessage(content: BroadcastNotificationContent): BroadcastMessage {
  return {
    channel: content.channel,
    ...(content.event === undefined ? {} : { event: content.event }),
    ...(content.payload === undefined ? {} : { payload: content.payload }),
  };
}

/** Event payloads are records on the bus; wrap anything else. */
function payloadRecord(payload: unknown): Record<string, unknown> {
  if (
    typeof payload === "object" &&
    payload !== null &&
    !Array.isArray(payload)
  ) {
    return payload as Record<string, unknown>;
  }
  return { payload };
}

/** Emit a catalog event by name; unknown names are skipped (hub-only). */
async function emitNamedEvent(event: string, payload: unknown): Promise<void> {
  const bus = eventBus();
  if (!bus.list().some((entry) => entry.name === event)) return;
  await bus.emit(event, payloadRecord(payload));
}

/** Deliver the broadcast channel; `undefined` when the notification has no builder. */
export async function deliverBroadcast<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(
  notification: NotificationDefinition<TData>,
  notifiable: Notifiable,
  data: TData,
  context: NotificationDeliveryContext
): Promise<BroadcastMessage | undefined> {
  const build = notification.broadcast;
  if (build === undefined) return undefined;
  const message = toMessage(build(data, notifiable));
  if (context.broadcast !== undefined) {
    await context.broadcast(message);
    return message;
  }
  broadcastToHub(
    message.channel,
    message.event === undefined
      ? message.payload
      : { event: message.event, data: message.payload }
  );
  if (message.event !== undefined) {
    await emitNamedEvent(message.event, message.payload);
  }
  return message;
}
