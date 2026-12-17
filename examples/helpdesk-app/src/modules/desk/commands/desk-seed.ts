import { defineCommand, KwivaError, loadService } from "@kwivajs/core";
import { dispatch } from "@kwivajs/jobs";

import { seedDemo } from "#/database/seeders/demo-seeder";
import { requireAppContext } from "#/app/context";
import { WarmTicketCacheJob } from "#/modules/desk/jobs/warm-ticket-cache-job";
import { WorkspaceService } from "#/modules/workspace/services/workspace-service";
import { withApp } from "./with-app";

// DeskSeedCommand — `kwiva desk:seed --workspace=<slug>`. Boots the app so
// the seeder and the follow-up warm job share the real service graph.
export const DeskSeedCommand = defineCommand({
  signature: "desk:seed {--workspace=acme-support : Workspace slug}",
  description: "Seed the idempotent help-desk demo workspace",
  handle: async (ctx) => {
    const slug = String(ctx.options["workspace"] ?? "acme-support");
    await withApp(async () => {
      await seedDemo();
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
      ctx.io.success(`seeded help desk; warm job ${jobId}`);
    });
  },
});
