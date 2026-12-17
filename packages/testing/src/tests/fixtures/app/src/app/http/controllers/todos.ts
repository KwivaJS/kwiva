import { defineController } from "@kwivajs/http";

import { Todo } from "../../models/todo";

// TodosController — explicit list/create endpoints (no auth in the fixture).
export const TodosController = defineController({
  prefix: "/todos",
  routes: (api) => {
    api.get("/", {
      summary: "List todos",
      handler: () => Todo.all(),
    });
    api.post("/", {
      summary: "Create a todo",
      handler: async (ctx) => {
        const title = (ctx.body as { title: string }).title;
        const row = await Todo.create({ title });
        return { id: row.id, title, done: false };
      },
    });
  },
});
