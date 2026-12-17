import { defineEvent } from "@kwivajs/events";

// Payloads are type aliases (not interfaces): `defineEvent` constrains the
// payload to `Record<string, unknown>`, and aliases carry the implicit index
// signature that satisfies it.
export type TodoCreated = {
  id: string;
  title: string;
  ownerId: string;
  ownerEmail: string;
  /** Opt-out for the team notification listener (audience demos + tests). */
  notify?: boolean;
};

// TodoCreatedEvent — emitted by the controller after a successful create.
// `broadcast` derives the per-owner WS channel (the http bridge maps it onto
// `channel`/`broadcast`); `broadcastWith` narrows the pushed payload.
export const TodoCreatedEvent = defineEvent<TodoCreated>({
  broadcast: (event) => `todos.${event.ownerId}`,
  broadcastAs: "todo.created",
  broadcastWith: (event) => ({ id: event.id, title: event.title }),
  listeners: ["notify-team", "broadcast-todo"],
});
