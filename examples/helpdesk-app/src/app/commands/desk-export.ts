import { defineCommand } from "@kwiva/core";
import { dispatch } from "@kwiva/jobs";

import { ticketServices } from "../events/context";
import { ExportTicketsJob } from "../jobs/export-tickets-job";

// DeskExportCommand — `kwiva desk:export --workspace=<slug>`. The command only
// enqueues work; the job writes CSV to storage and produces the signed URL.
export const DeskExportCommand = defineCommand({
  signature: "desk:export {--workspace=acme-support : Workspace slug or id}",
  description: "Queue a CSV export of a workspace's tickets",
  handle: async (ctx) => {
    const slug = String(ctx.options["workspace"] ?? "acme-support");
    const services = ticketServices();
    const workspace =
      services === undefined
        ? undefined
        : await services.WorkspaceService.bySlug(slug);
    const jobId = await dispatch(ExportTicketsJob, {
      workspace: workspace?.id ?? slug,
    });
    ctx.io.success(`queued ticket export ${jobId} for ${slug}`);
  },
});
