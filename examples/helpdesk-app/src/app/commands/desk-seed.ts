import { defineCommand } from "@kwiva/core";
import { dispatch } from "@kwiva/jobs";

import { seedDemo } from "../../database/seeders/demo-seeder";
import { ticketServices } from "../events/context";
import { WarmSearchIndexJob } from "../jobs/warm-search-index-job";

// DeskSeedCommand — `kwiva desk:seed`. The seeder is idempotent; the follow-up
// job warms the search index without needing a requesting user.
export const DeskSeedCommand = defineCommand({
  signature: "desk:seed {--workspace=acme-support : Workspace slug to warm}",
  description: "Seed the idempotent help-desk demo workspace",
  handle: async (ctx) => {
    await seedDemo();
    const services = ticketServices();
    const slug = String(ctx.options["workspace"] ?? "acme-support");
    const workspace =
      services === undefined
        ? undefined
        : await services.WorkspaceService.bySlug(slug);
    const jobId = await dispatch(WarmSearchIndexJob, {
      workspace: workspace?.id ?? slug,
    });
    ctx.io.success(`seeded help desk; reindex job ${jobId}`);
  },
});
