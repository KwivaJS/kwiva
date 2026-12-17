import { defineCommand, KwivaError, loadService } from "@kwivajs/core";
import { dispatch } from "@kwivajs/jobs";

import { requireAppContext } from "#/app/context";
import { ExportTicketsJob } from "#/modules/desk/jobs/export-tickets-job";
import { WorkspaceService } from "#/modules/workspace/services/workspace-service";
import { withApp } from "./with-app";

// DeskExportCommand — `kwiva desk:export --workspace=<slug>`. The command
// only enqueues work; the job writes CSV to storage and produces the URL.
export const DeskExportCommand = defineCommand({
  signature: "desk:export {--workspace=acme-support : Workspace slug}",
  description: "Queue a CSV export of a workspace's tickets",
  handle: async (ctx) => {
    const slug = String(ctx.options["workspace"] ?? "acme-support");
    await withApp(async () => {
      const workspace = await loadService(
        WorkspaceService,
        requireAppContext()
      ).bySlug(slug);
      if (workspace === null) {
        throw new KwivaError("NOT_FOUND", `workspace "${slug}" not found`);
      }
      const jobId = await dispatch(ExportTicketsJob, {
        workspace: workspace.id,
      });
      ctx.io.success(`queued ticket export ${jobId} for ${slug}`);
    });
  },
});
