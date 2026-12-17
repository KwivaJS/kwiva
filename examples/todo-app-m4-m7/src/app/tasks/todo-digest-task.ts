import { defineTask, dispatch } from "@kwivajs/jobs";

import { NOTIFY_TEAM } from "../listeners/notify-team-listener";
import { SendTodoDigestJob } from "../jobs/send-todo-digest-job";

// TodoDigestTask — runs every minute (`@minutely`) and enqueues the digest
// job. Tasks never do the work inline: they dispatch, and a worker executes
// (that is what makes scheduled work retryable and recordable).
export const TodoDigestTask = defineTask({
  schedule: "@minutely",
  description: "Queue the todo digest email",
  handler: async (ctx) => {
    await dispatch(SendTodoDigestJob, { email: NOTIFY_TEAM });
    ctx.logger.info("queued todo digest", { at: ctx.now.toISOString() });
  },
});
