import { defineCommand } from "@kwiva/core";
import { getDb, reindexSearch } from "@kwiva/data";
import { dispatch } from "@kwiva/jobs";

import { WarmSearchIndexJob } from "../jobs/warm-search-index-job";

// DeskReindexCommand — `kwiva desk:reindex`. Rebuilds the Postgres FTS index
// declared by the Ticket model, then queues a warm job for service-backed
// reads. The CLI works through @kwiva/data; no engine is imported here.
export const DeskReindexCommand = defineCommand({
  signature: "desk:reindex {--workspace= : Workspace slug to warm}",
  description: "Rebuild help-desk search indexes",
  handle: async (ctx) => {
    await reindexSearch(getDb(), "tickets");
    const workspace =
      typeof ctx.options["workspace"] === "string" &&
      ctx.options["workspace"].length > 0
        ? ctx.options["workspace"]
        : undefined;
    const jobId = await dispatch(WarmSearchIndexJob, { workspace });
    ctx.io.success(`reindexed tickets; warm job ${jobId}`);
  },
});
