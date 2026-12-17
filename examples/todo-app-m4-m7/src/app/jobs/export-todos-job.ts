import { v } from "@kwivajs/http";
import { defineJob } from "@kwivajs/jobs";
import { Todo } from "../models/todo";

export type ExportTodosInput = { ownerId: string };

// ExportTodosJob — a per-owner export that reads the database inside the job
// body (jobs run outside the request, so they own their own reads). Batched by
// `POST /todos/export`; input validation keeps a missing owner id from ever
// reaching the handler.
export const ExportTodosJob = defineJob<ExportTodosInput>({
  input: v.object({ ownerId: v.pipe(v.string(), v.minLength(1)) }),
  queue: "default",
  handler: async (input) => {
    const rows = await Todo.ownedBy(input.ownerId)
      .orderBy("created_at", "desc")
      .get();
    return rows.length;
  },
});
