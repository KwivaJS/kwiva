import { defineCommand } from "@kwiva/core";
import { dispatch } from "@kwiva/jobs";

import { ticketServices } from "../events/context";
import { ExportTicketsJob } from "../jobs/export-tickets-job";

function option(
  options: Record<string, string | boolean | undefined>,
  key: string
): string | undefined {
  const value = options[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

// DeskExportCommand — `kwiva desk:export --workspace=<slug>`. The command only
// enqueues work; the job writes CSV to storage and produces the signed URL.
export const DeskExportCommand = defineCommand({
  name: "desk:export",
  description: "Queue a CSV export of a workspace's tickets",
  options: {
    workspace: {
      type: "option",
      description: "Workspace slug or id",
      default: "acme-support",
    },
  },
  handler: async (options) => {
    const slug = option(options, "workspace") ?? "acme-support";
    const services = ticketServices();
    const workspace =
      services === undefined
        ? undefined
        : await services.WorkspaceService.bySlug(slug);
    const jobId = await dispatch(ExportTicketsJob, {
      workspace: workspace?.id ?? slug,
    });
    process.stdout.write(`queued ticket export ${jobId} for ${slug}\n`);
  },
});
