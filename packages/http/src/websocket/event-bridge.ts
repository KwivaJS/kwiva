// Event broadcasting bridge — domain events onto WS channels (Laravel's
// `ShouldBroadcast`, Kwiva-idiomatic).
//
// Declarative broadcast config lives on the event (`defineEvent` options);
// this module maps it onto `channel`/`broadcast`. `@kwivajs/events` stays
// transport-agnostic — this package owns the only events→delivery edge.
// Private/presence markers declare the topic; subscription policies attach
// via `channel(name).policy(...)` at the app layer. (`toOthers` needs a
// sender-aware hub and stays future.)

import type { BroadcastChannel, KwivaEvent } from "@kwivajs/events";

import { broadcast, channel } from "./channel.js";

/** Per-call overrides for `broadcastEvent` (defaults come from the event). */
export interface BroadcastEventOverrides<T extends Record<string, unknown>> {
  channels?: BroadcastChannel | BroadcastChannel[];
  as?: string;
  with?: (data: T) => unknown;
  when?: (data: T) => boolean | Promise<boolean>;
}

function channelName(entry: BroadcastChannel): string {
  if (typeof entry === "string") return entry;
  if ("private" in entry) return entry.private;
  return entry.presence;
}

/**
 * Broadcast one event payload onto its channels; resolves the channel names
 * used (empty when gated off or when the event declares no channels).
 */
export async function broadcastEvent<T extends Record<string, unknown>>(
  event: KwivaEvent<T>,
  data: T,
  overrides: BroadcastEventOverrides<T> = {}
): Promise<string[]> {
  const when = overrides.when ?? event.broadcastWhen;
  if (when !== undefined && !(await when(data))) return [];
  const on = overrides.channels ?? event.broadcastOn;
  const names: string[] = [];
  if (on !== undefined) {
    for (const entry of Array.isArray(on) ? on : [on]) {
      names.push(channelName(entry));
    }
  } else {
    const fallback = event.channelFor(data);
    if (fallback !== undefined) names.push(fallback);
  }
  const pick = overrides.with ?? event.broadcastWith;
  const payload = pick !== undefined ? pick(data) : data;
  const as = overrides.as ?? event.broadcastAs;
  const message = as !== undefined ? { event: as, data: payload } : payload;
  for (const name of names) {
    channel(name);
    broadcast(name, message);
  }
  return names;
}

/** Emit, then broadcast; resolves the channel names used. */
export async function emitAndBroadcast<T extends Record<string, unknown>>(
  event: KwivaEvent<T>,
  data: T,
  overrides: BroadcastEventOverrides<T> = {}
): Promise<string[]> {
  await event.emit(data);
  return broadcastEvent(event, data, overrides);
}
