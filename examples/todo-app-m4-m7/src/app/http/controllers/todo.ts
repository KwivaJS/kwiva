import { authorize, authorizeGate } from "@kwivajs/auth";
import type { User } from "@kwivajs/core";
import { defineController, error } from "@kwivajs/http";
import { dispatch, dispatchBatch } from "@kwivajs/jobs";

import { TodoCompletedEvent } from "../../events/todo-completed";
import { TodoCreatedEvent } from "../../events/todo-created";
import { ExportTodosJob } from "../../jobs/export-todos-job";
import { SendTodoNoticeJob } from "../../jobs/send-todo-notice-job";
import {
  CreateTodo,
  DestroyTodo,
  ExportTodos,
  ListTodos,
  SummaryTodos,
  UpdateTodo,
  todoViewOf,
} from "../contracts/todos";
import { OwnerGate } from "../../policies/owner-gate";
import { RequireAuth } from "../../auth/middleware";
import { loadService } from "@kwivajs/core";
import { TodoStatsService } from "../../services/todo-stats";
import { Todo } from "../../models/todo";

const ownerEmail = (user: User): string =>
  typeof user.email === "string" ? user.email : "unknown@example.com";

export const TodoController = defineController({
  prefix: "/todos",
  routes: (api) => {
    // Guard scope: every route below is authenticated and carries the ambient
    // auth scope (so `authorize("todos.update", todo)` resolves in handlers).
    api.guard({ middleware: [RequireAuth] }, (todos) => {
      todos.get("/", {
        contract: ListTodos,
        summary: "List the caller's todos",
        description:
          "Scoped to the authenticated owner; `?filter=open|done` narrows.",
        tags: ["todos"],
        handler: (ctx) => {
          const ownerId = ctx.user?.id ?? "";
          const filter = ctx.input.query.filter ?? "all";
          const scoped = Todo.ownedBy(ownerId);
          const query =
            filter === "open"
              ? scoped.open()
              : filter === "done"
                ? scoped.done()
                : scoped;
          return query.orderBy("created_at", "desc").get();
        },
      });

      todos.get("/summary", {
        contract: SummaryTodos,
        summary: "Todo board summary",
        description: "Counts from the shared TodoStatsService.",
        tags: ["todos"],
        handler: (ctx) => {
          const stats = loadService(TodoStatsService, ctx);
          return stats.counts();
        },
      });

      todos.post("/", {
        contract: CreateTodo,
        summary: "Create a todo",
        description:
          "Creates a todo owned by the caller, emits TodoCreated (mail + WS), " +
          "and queues a notice job.",
        tags: ["todos"],
        handler: async (ctx) => {
          const user = ctx.user;
          if (user === null) {
            throw error("UNAUTHORIZED", "Authentication required");
          }
          const created = await Todo.create({
            title: ctx.input.body.title,
            ownerId: user.id,
          });
          const view = todoViewOf(created);
          const email = ownerEmail(user);
          await TodoCreatedEvent.emit({
            id: view.id,
            title: view.title,
            ownerId: view.ownerId,
            ownerEmail: email,
          });
          await dispatch(SendTodoNoticeJob, {
            todoId: view.id,
            title: view.title,
            ownerEmail: email,
          });
          return created;
        },
      });

      // No `GET /:id` here: `/todos/:id` is the SSR page, and a path cannot be
      // both a page and an API route (the page route wins). The page serves
      // HTML to browsers and the `{ component, url, props }` envelope to
      // `Accept: application/json` clients, so API reads go through it.
      todos.patch("/:id", {
        contract: UpdateTodo,
        summary: "Update a todo",
        tags: ["todos"],
        handler: async (ctx) => {
          const row = await Todo.findOrFail(ctx.params.id);
          authorize("todos.update", row);
          const wasDone = row.done;
          await row.update(ctx.input.body);
          if (ctx.input.body.done === true && wasDone === false) {
            await TodoCompletedEvent.emit({
              id: row.id,
              title: row.title,
              ownerId: row.ownerId,
            });
          }
          return Todo.findOrFail(ctx.params.id);
        },
      });

      todos.delete("/:id", {
        contract: DestroyTodo,
        summary: "Delete a todo",
        tags: ["todos"],
        handler: async (ctx) => {
          const row = await Todo.findOrFail(ctx.params.id);
          // Gate form (no policy file): same 403 path as `authorize`.
          authorizeGate(OwnerGate, ctx.user, row);
          await row.delete();
          return new Response(null, { status: 204 });
        },
      });

      todos.post("/export", {
        contract: ExportTodos,
        summary: "Export the caller's todos",
        description: "Queues a batch export job for the authenticated owner.",
        tags: ["todos"],
        handler: async (ctx) => {
          const ownerId = ctx.user?.id ?? "";
          const result = await dispatchBatch({
            jobs: [{ job: ExportTodosJob, input: { ownerId } }],
          });
          return { dispatched: result.results.length };
        },
      });
    });
  },
});
