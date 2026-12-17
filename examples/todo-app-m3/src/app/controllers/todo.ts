import { defineController } from "@kwivajs/http";
import { Todo } from "../models/todo";
import { TodoCreatedEvent } from "../events/todo-created";
import {
  CreateTodo,
  DestroyTodo,
  ListTodos,
  ShowTodo,
  UpdateTodo,
  todoViewOf,
} from "../http/contracts/todos";

/** Team inbox notified on every created todo (wired in `bootstrap/server`). */
export const NOTIFY_TO = "team@example.com";

export const TodoController = defineController({
  prefix: "/todos",
  routes: (api) => {
    api.get("/", {
      contract: ListTodos,
      summary: "List todos",
      description: "Returns every todo, newest last.",
      tags: ["todos"],
      handler: () => Todo.all(),
    });
    api.post("/", {
      contract: CreateTodo,
      summary: "Create a todo",
      description: "Creates a todo and emits TodoCreated (server notifies).",
      tags: ["todos"],
      handler: async (ctx) => {
        const created = await Todo.create({ title: ctx.input.body.title });
        const view = todoViewOf(created);
        await TodoCreatedEvent.emit({ id: view.id, title: view.title });
        return created;
      },
    });
    api.get("/:id", {
      contract: ShowTodo,
      summary: "Get a todo",
      tags: ["todos"],
      handler: (ctx) => Todo.findOrFail(ctx.params.id),
    });
    api.patch("/:id", {
      contract: UpdateTodo,
      summary: "Update a todo",
      tags: ["todos"],
      handler: async (ctx) => {
        const row = await Todo.findOrFail(ctx.params.id);
        await (
          row as unknown as { update(v: unknown): Promise<unknown> }
        ).update(ctx.input.body);
        return Todo.findOrFail(ctx.params.id);
      },
    });
    api.delete("/:id", {
      contract: DestroyTodo,
      summary: "Delete a todo",
      tags: ["todos"],
      handler: async (ctx) => {
        await Todo.destroy(ctx.params.id);
        return new Response(null, { status: 204 });
      },
    });
  },
});
