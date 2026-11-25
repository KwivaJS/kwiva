// Router event timeline — the minimal devtools surface for navigation.
// It never renders UI itself; inspectors can subscribe or read the snapshot.

import {
  RouterEvents,
  type RouterEvent,
  type RouterEventPayload,
} from "./navigation";

/** One timeline entry. */
export interface RouterTimelineEntry {
  readonly at: number;
  readonly event: RouterEvent;
  readonly payload: RouterEventPayload;
}

/** A bounded, read-only event log. */
export interface RouterTimeline {
  readonly entries: ReadonlyArray<RouterTimelineEntry>;
  dispose(): void;
}

/** Record router events into a bounded timeline (default 200 entries). */
export function createRouterTimeline(
  events: RouterEvents,
  limit = 200
): RouterTimeline {
  const entries: RouterTimelineEntry[] = [];
  const eventsToTrack: RouterEvent[] = [
    "start",
    "finish",
    "error",
    "abort",
    "cache-hit",
    "prefetch",
    "blocked",
    "restore",
  ];
  const unsubscribes = eventsToTrack.map((event) =>
    events.on(event, (payload) => {
      entries.push({ at: Date.now(), event, payload });
      if (entries.length > limit) entries.splice(0, entries.length - limit);
    })
  );
  return {
    entries,
    dispose: () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    },
  };
}
