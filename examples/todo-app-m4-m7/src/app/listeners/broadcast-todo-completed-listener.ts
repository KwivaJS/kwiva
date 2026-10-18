import { defineListener } from "@kwiva/events";
import { broadcastEvent } from "@kwiva/http";

import { TodoCompletedEvent } from "../events/todo-completed";

// BroadcastTodoCompletedListener — the events → WebSocket edge for
// completions. Unlike `TodoCreatedEvent`, this event has no `broadcastWith`,
// so the whole payload rides the `todo.completed` message.
export const BroadcastTodoCompletedListener = defineListener({
  on: TodoCompletedEvent,
  handle: async (event) => {
    await broadcastEvent(TodoCompletedEvent, event);
  },
});
