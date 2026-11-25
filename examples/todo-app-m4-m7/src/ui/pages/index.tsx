import { definePage, Link } from "@kwiva/ui";
import type { PageLoadContext } from "@kwiva/ui";

import type {
  TodoCounts,
  TodoItem,
  TodoStatsApi,
} from "../../app/services/todo-stats";
import { serviceOf } from "../lib/services";

type IndexProps = {
  authed: boolean;
  todos: TodoItem[];
  counts: TodoCounts | null;
};

// IndexPage — `/` (derived from `index.tsx`, ADR-0014). `load` runs on the
// server: it reads the boot-instantiated TodoStatsService through the app
// context (type-only import keeps the data engine out of the browser bundle).
export const IndexPage = definePage<IndexProps>({
  head: { title: "Todos — Kwiva" },
  load: async (ctx: PageLoadContext): Promise<IndexProps> => {
    const user = ctx.user;
    if (user === null) return { authed: false, todos: [], counts: null };
    const stats = serviceOf<TodoStatsApi>(ctx, "TodoStatsService");
    if (stats === undefined) return { authed: true, todos: [], counts: null };
    const [todos, counts] = await Promise.all([
      stats.list(user.id),
      stats.counts(),
    ]);
    return { authed: true, todos, counts };
  },
  render: ({ authed, todos, counts }) => (
    <>
      <h2>Todos</h2>
      {counts !== null ? (
        <p className="stats">
          {counts.open} open · {counts.done} done · {counts.total} total
        </p>
      ) : null}
      {authed ? null : (
        <p>
          <Link to="/login">Sign in</Link> to see your board.
        </p>
      )}
      <ul className="todo-list">
        {todos.map((todo) => (
          <li key={todo.id} className={todo.done ? "todo todo--done" : "todo"}>
            <Link to="/todos/:id" params={{ id: todo.id }}>
              {todo.title}
            </Link>
          </li>
        ))}
      </ul>
      {authed && todos.length === 0 ? (
        <p>Nothing yet — create one with POST /todos.</p>
      ) : null}
    </>
  ),
});
