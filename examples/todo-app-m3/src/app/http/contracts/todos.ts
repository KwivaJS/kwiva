// Todo contracts — one `defineContract` per route (request validation +
// response view). Imported by the controller; not a discovered unit.

import { defineContract, v } from "@kwivajs/http";

const TodoView = v.object({
  id: v.string(),
  title: v.string(),
  done: v.boolean(),
});

const TodoListView = v.array(TodoView);

const CreateTodoBody = v.object({
  title: v.pipe(v.string(), v.minLength(1)),
});

const UpdateTodoBody = v.object({
  title: v.optional(v.pipe(v.string(), v.minLength(1))),
  done: v.optional(v.boolean()),
});

export interface TodoRow {
  id: string;
  title: string;
  done: boolean;
}

/** Map a model row to its wire view (response `transform`). */
export function todoViewOf(row: unknown): TodoRow {
  return (row as { toJSON(): TodoRow }).toJSON();
}

function todoListOf(rows: unknown): TodoRow[] {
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
  response: {
    schema: TodoListView,
    transform: (rows) => todoListOf(rows),
  },
});

export const ShowTodo = defineContract({
  response: {
    schema: TodoView,
    transform: (row) => todoViewOf(row),
  },
});

export const UpdateTodo = defineContract({
  request: { body: UpdateTodoBody },
  response: {
    schema: TodoView,
    transform: (row) => todoViewOf(row),
  },
});

export const DestroyTodo = defineContract({
  request: { params: v.object({ id: v.string() }) },
});
