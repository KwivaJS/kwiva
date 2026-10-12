import { defineController, v, type HttpContext } from "@kwiva/http";
import { KwivaError } from "@kwiva/core";
import { Todo } from "../models/todo";
import { TodoCreatedEvent } from "../events/todo-created";

const CreateTodoInput = v.object({
  body: v.object({ title: v.pipe(v.string(), v.minLength(1)) }),
});

const UpdateTodoInput = v.object({
  body: v.object({
    title: v.optional(v.pipe(v.string(), v.minLength(1))),
    done: v.optional(v.boolean()),
  }),
});

const TodoView = v.object({
  id: v.string(),
  title: v.string(),
  done: v.boolean(),
});

const TodoListView = v.array(TodoView);

interface TodoRow {
  id: string;
  title: string;
  done: boolean;
}

function viewOf(row: unknown): TodoRow {
  return (row as { toJSON(): TodoRow }).toJSON();
}

/** Team inbox notified on every created todo (wired in `bootstrap/server`). */
export const NOTIFY_TO = "team@example.com";

/** Path params are optional in the type — the route match guarantees them. */
function routeParam(ctx: HttpContext, name: string): string {
  const value = ctx.params[name];
  if (value === undefined)
    throw new KwivaError("BAD_REQUEST", `Missing route param "${name}"`);
  return value;
}

export const TodoController = defineController({
  prefix: "/todos",
  routes: (api) => {
    api.get("/", {
      output: TodoListView,
      summary: "List todos",
      description: "Returns every todo, newest last.",
      tags: ["todos"],
      handler: async () => (await Todo.all()).map(viewOf),
    });
    api.post("/", {
      input: CreateTodoInput,
      output: TodoView,
      summary: "Create a todo",
      description: "Creates a todo and emits TodoCreated (server notifies).",
      tags: ["todos"],
      handler: async (ctx) => {
        const body = ctx.input.body as { title: string };
        const view = viewOf(await Todo.create({ title: body.title }));
        await TodoCreatedEvent.emit({ id: view.id, title: view.title });
        return view;
      },
    });
    api.get("/:id", {
      output: TodoView,
      summary: "Get a todo",
      tags: ["todos"],
      handler: async (ctx) =>
        viewOf(await Todo.findOrFail(routeParam(ctx, "id"))),
    });
    api.patch("/:id", {
      input: UpdateTodoInput,
      output: TodoView,
      summary: "Update a todo",
      tags: ["todos"],
      handler: async (ctx) => {
        const row = await Todo.findOrFail(routeParam(ctx, "id"));
        await (
          row as unknown as { update(v: unknown): Promise<unknown> }
        ).update(ctx.input.body);
        return viewOf(await Todo.findOrFail(routeParam(ctx, "id")));
      },
    });
    api.delete("/:id", {
      summary: "Delete a todo",
      tags: ["todos"],
      handler: async (ctx) => {
        await Todo.destroy(routeParam(ctx, "id"));
        return new Response(null, { status: 204 });
      },
    });
  },
});
