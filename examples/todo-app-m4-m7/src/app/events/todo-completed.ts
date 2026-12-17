import { defineEvent } from "@kwivajs/events";

export type TodoCompleted = {
  id: string;
  title: string;
  ownerId: string;
};

// TodoCompletedEvent — emitted when a todo flips to done. `listeners` is
// metadata naming the consumer; delivery comes from that listener's
// subscription (`BroadcastTodoCompletedListener`).
export const TodoCompletedEvent = defineEvent<TodoCompleted>({
  broadcast: (event) => `todos.${event.ownerId}`,
  broadcastAs: "todo.completed",
  listeners: ["broadcast-todo-completed"],
});
