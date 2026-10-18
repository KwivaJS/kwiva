import { definePage, Link, notFound } from "@kwiva/ui";
import type { PageLoadContext } from "@kwiva/ui";

import type { TodoItem, TodoStatsApi } from "../../../app/services/todo-stats";
import { serviceOf } from "../../lib/services";

type TodoDetailProps = {
  todo: TodoItem;
};

// TodoDetailPage — `/todos/:id` (derived from `todos/$id.tsx`, ADR-0014).
// Runs behind `RequireAuth` (wired at boot); `load` re-checks the ability
// ambiently via `ctx.can` (installed by `requireAuth`) and 404s rather than
// leaking the existence of another owner's row.
export const TodoDetailPage = definePage<TodoDetailProps>({
  head: { title: "Todo — Kwiva" },
  load: async (ctx: PageLoadContext): Promise<TodoDetailProps> => {
    const id = ctx.params.id;
    if (id === undefined) notFound();
    const stats = serviceOf<TodoStatsApi>(ctx, "TodoStatsService");
    if (stats === undefined) notFound();
    const todo = await stats.byId(id);
    if (todo === null) notFound();
    if (ctx.can !== undefined && !ctx.can("todos.view", todo)) notFound();
    return { todo };
  },
  render: ({ todo }) => (
    <section className="todo-detail">
      <h2>{todo.title}</h2>
      <p className="todo-detail__state">{todo.done ? "Completed" : "Open"}</p>
      <p>
        <Link href="/">Back to the board</Link>
      </p>
    </section>
  ),
});
