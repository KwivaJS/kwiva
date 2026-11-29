import { defineCommand } from "@kwiva/core";
import { dispatch } from "@kwiva/jobs";

import { seedDemo } from "../../database/seeders/demo-seeder";
import { ticketServices } from "../events/context";
import { WarmSearchIndexJob } from "../jobs/warm-search-index-job";

// DeskSeedCommand — `kwiva desk:seed`. The seeder is idempotent; the follow-up
// job warms the search index without needing a requesting user.
export const DeskSeedCommand = defineCommand({
  name: "desk:seed",
  description: "Seed the idempotent help-desk demo workspace",
  options: {
    workspace: {
      type: "option",
      description: "Workspace slug to warm after seeding",
      default: "acme-support",
    },
  },
  handler: async (options) => {
    await seedDemo();
    const services = ticketServices();
    const slug = String(options["workspace"] ?? "acme-support");
    const workspace =
      services === undefined
        ? undefined
        : await services.WorkspaceService.bySlug(slug);
    const jobId = await dispatch(WarmSearchIndexJob, {
      workspace: workspace?.id ?? slug,
    });
    process.stdout.write(`seeded help desk; reindex job ${jobId}\n`);
  },
});
