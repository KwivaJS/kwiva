import { defineListener } from "@kwivajs/events";
import { broadcastEvent } from "@kwivajs/http";

import { TodoCreatedEvent } from "../events/todo-created";

// BroadcastTodoListener — the events → WebSocket delivery edge. `@kwivajs/events`
// stays transport-agnostic; `@kwivajs/http` owns the only fan-out to
// `channel`/`broadcast`, applied here via the declarative broadcast config on
// the event (`broadcast`/`broadcastAs`/`broadcastWith`).
export const BroadcastTodoListener = defineListener({
  on: TodoCreatedEvent,
  handle: async (event) => {
    await broadcastEvent(TodoCreatedEvent, event);
  },
});
