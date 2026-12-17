import { defineEvent } from "@kwivajs/events";

export type TodoCreated = {
  id: string;
  title: string;
};

export const TodoCreatedEvent = defineEvent<TodoCreated>({
  broadcast: (e) => `todos.${e.id}`,
  listeners: ["notify"],
});
