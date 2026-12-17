import { defineTask } from "@kwivajs/jobs";

import { Todo } from "../models/todo";

// PruneDoneTodosTask — a scheduled task (03:00 daily, cron, UTC via the
// scheduler's timezone). Tasks without a schedule are manual-only; this one
// runs through the scheduler loop or `runTask(...)` by hand.
export const PruneDoneTodosTask = defineTask({
  schedule: "0 3 * * *",
  description: "Delete completed todos",
  preventOverlapping: true,
  handler: async (ctx) => {
    const done = await Todo.done().get();
    for (const row of done) {
      await Todo.destroy(row.id);
    }
    ctx.logger.info("pruned completed todos", { count: done.length });
    return done.length;
  },
});
