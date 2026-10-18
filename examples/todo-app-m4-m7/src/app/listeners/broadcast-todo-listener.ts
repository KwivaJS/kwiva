import { defineListener } from "@kwiva/events";
import { broadcastEvent } from "@kwiva/http";

import { TodoCreatedEvent } from "../events/todo-created";

// BroadcastTodoListener — the events → WebSocket delivery edge. `@kwiva/events`
// stays transport-agnostic; `@kwiva/http` owns the only fan-out to
// `channel`/`broadcast`, applied here via the declarative broadcast config on
// the event (`broadcast`/`broadcastAs`/`broadcastWith`).
export const BroadcastTodoListener = defineListener({
  on: TodoCreatedEvent,
  handle: async (event) => {
    await broadcastEvent(TodoCreatedEvent, event);
  },
});
