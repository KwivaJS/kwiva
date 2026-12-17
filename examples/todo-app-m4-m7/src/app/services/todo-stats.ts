import { defineService } from "@kwivajs/core";

import { Todo } from "../models/todo";

export type TodoCounts = {
  total: number;
  open: number;
  done: number;
};

/** Plain wire shape handed to pages (never a model instance). */
export type TodoItem = {
  id: string;
  title: string;
  done: boolean;
  ownerId: string;
};

export type TodoFilter = "all" | "open" | "done";

// Type alias (not interface) so it satisfies `defineService`'s
// `Record<string, unknown>` bound.
export type TodoStatsApi = {
  counts(): Promise<TodoCounts>;
  ownedCount(ownerId: string): Promise<number>;
  list(ownerId: string, filter?: TodoFilter): Promise<TodoItem[]>;
  byId(id: string): Promise<TodoItem | null>;
};

const toItem = (row: {
  id: string;
  title: string;
  done: boolean;
  ownerId: string;
}): TodoItem => ({
  id: row.id,
  title: row.title,
  done: row.done,
  ownerId: row.ownerId,
});

// TodoStatsService — business logic shared by HTTP routes, pages, and jobs.
// The factory runs once at boot with the app context; other services resolve
// lazily via `context.services.<Name>`.
//
// Pages reach it through an app-local page accessor (a type-only import
// of this module keeps the data engine out of the browser bundle).
export const TodoStatsService = defineService<TodoStatsApi>(() => ({
  async counts(): Promise<TodoCounts> {
    const [total, open, done] = await Promise.all([
      Todo.count(),
      Todo.open().count(),
      Todo.done().count(),
    ]);
    return { total, open, done };
  },
  async ownedCount(ownerId: string): Promise<number> {
    return Todo.ownedBy(ownerId).count();
  },
  async list(ownerId: string, filter: TodoFilter = "all"): Promise<TodoItem[]> {
    const scoped = Todo.ownedBy(ownerId);
    const query =
      filter === "open"
        ? scoped.open()
        : filter === "done"
          ? scoped.done()
          : scoped;
    const rows = await query.orderBy("created_at", "desc").get();
    return rows.map((row) => toItem(row));
  },
  async byId(id: string): Promise<TodoItem | null> {
    const row = await Todo.find(id);
    return row === null ? null : toItem(row);
  },
}));
