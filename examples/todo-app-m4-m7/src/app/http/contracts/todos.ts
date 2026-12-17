// Todo contracts — one `defineContract` per route (request validation +
// response view + request hooks). Imported by the controller; not a
// discovered unit.

import { defineContract, v } from "@kwivajs/http";

const TodoView = v.object({
  id: v.string(),
  title: v.string(),
  done: v.boolean(),
  ownerId: v.string(),
});

const TodoListView = v.array(TodoView);

const ExportView = v.object({ dispatched: v.number() });

const SummaryView = v.object({
  total: v.number(),
  open: v.number(),
  done: v.number(),
});

const CreateTodoBody = v.object({
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
});

const UpdateTodoBody = v.object({
  title: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(200))),
  done: v.optional(v.boolean()),
});

const ListTodoQuery = v.object({
  filter: v.optional(v.picklist(["all", "open", "done"])),
});

export interface TodoRow {
  id: string;
  title: string;
  done: boolean;
  ownerId: string;
}

/** Map a model row to its wire view (response `transform`). */
export function todoViewOf(row: unknown): TodoRow {
  return (row as { toJSON(): TodoRow }).toJSON();
}

/** Map a result set to views. */
export function todoListOf(rows: unknown): TodoRow[] {
  return (rows as Array<{ toJSON(): TodoRow }>).map((row) => row.toJSON());
}

export const CreateTodo = defineContract({
  request: { body: CreateTodoBody },
  response: {
    schema: TodoView,
    status: 201,
    transform: (row) => todoViewOf(row),
  },
});

export const ListTodos = defineContract({
  request: { query: ListTodoQuery },
  response: {
    schema: TodoListView,
    transform: (rows) => todoListOf(rows),
  },
});

export const UpdateTodo = defineContract({
  request: {
    params: v.object({ id: v.string() }),
    body: UpdateTodoBody,
  },
  response: {
    schema: TodoView,
    transform: (row) => todoViewOf(row),
  },
});

export const DestroyTodo = defineContract({
  request: { params: v.object({ id: v.string() }) },
});

export const ExportTodos = defineContract({
  response: { schema: ExportView },
});

export const SummaryTodos = defineContract({
  response: { schema: SummaryView },
});
