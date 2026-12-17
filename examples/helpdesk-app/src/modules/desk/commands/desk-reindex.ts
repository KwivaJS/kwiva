import { defineCommand, KwivaError, loadService } from "@kwivajs/core";
import { getDb, reindexSearch } from "@kwivajs/data";
import { dispatch } from "@kwivajs/jobs";

import { requireAppContext } from "#/app/context";
import { WarmTicketCacheJob } from "#/modules/desk/jobs/warm-ticket-cache-job";
import { WorkspaceService } from "#/modules/workspace/services/workspace-service";
import { withApp } from "./with-app";

// DeskReindexCommand — `kwiva desk:reindex [--workspace=<slug>]`. Rebuilds
// the tickets GIN index through @kwivajs/data, then warms one workspace.
export const DeskReindexCommand = defineCommand({
  signature: "desk:reindex {--workspace= : Workspace slug to warm}",
  description: "Rebuild help-desk search indexes",
  handle: async (ctx) => {
    const slug =
      typeof ctx.options["workspace"] === "string" &&
      ctx.options["workspace"].length > 0
        ? ctx.options["workspace"]
        : undefined;
    await withApp(async () => {
      await reindexSearch(getDb(), "tickets");
      if (slug === undefined) {
        ctx.io.success("reindexed tickets");
        return;
      }
      const workspace = await loadService(
        WorkspaceService,
        requireAppContext()
      ).bySlug(slug);
      if (workspace === null) {
        throw new KwivaError("NOT_FOUND", `workspace "${slug}" not found`);
      }
      const jobId = await dispatch(WarmTicketCacheJob, {
        workspace: workspace.id,
      });
      ctx.io.success(`reindexed tickets; warm job ${jobId}`);
    });
  },
});
