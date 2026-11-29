import { defineCommand } from "@kwiva/core";
import { getDb, reindexSearch } from "@kwiva/data";
import { dispatch } from "@kwiva/jobs";

import { WarmSearchIndexJob } from "../jobs/warm-search-index-job";

// DeskReindexCommand — `kwiva desk:reindex`. Rebuilds the Postgres FTS index
// declared by the Ticket model, then queues a warm job for service-backed
// reads. The CLI works through @kwiva/data; no engine is imported here.
export const DeskReindexCommand = defineCommand({
  name: "desk:reindex",
  description: "Rebuild help-desk search indexes",
  options: {
    workspace: {
      type: "option",
      description: "Optional workspace slug to warm after reindex",
    },
  },
  handler: async (options) => {
    await reindexSearch(getDb(), "tickets");
    const workspace =
      typeof options["workspace"] === "string" &&
      options["workspace"].length > 0
        ? options["workspace"]
        : undefined;
    const jobId = await dispatch(WarmSearchIndexJob, { workspace });
    process.stdout.write(`reindexed tickets; warm job ${jobId}\n`);
  },
});
