import { definePolicy } from "@kwivajs/auth";
import type { User } from "@kwivajs/core";

/** The resource shape the rules read (a Todo model instance satisfies it). */
export interface TodoResource {
  ownerId: string;
  done: boolean;
}

const ownerOf = (user: User, todo: TodoResource): boolean =>
  todo.ownerId === user.id;

// TodoPolicy — resource-scoped authorization (`todos.<action>`). Registered
// at boot as the `todo` segment, so ambient `can("todos.update", todo)` and
// `authorize("todos.update", todo)` resolve here. Deny by default: the
// engine fails closed on unknown actions and throwing rules.
export const TodoPolicy = definePolicy<TodoResource>({
  view: (user, todo) => ownerOf(user, todo) || todo.done,
  create: () => true,
  update: (user, todo) => ownerOf(user, todo),
  delete: (user, todo) => ownerOf(user, todo),
});
