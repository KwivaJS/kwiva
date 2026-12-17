import { defineCommand, KwivaError, loadService } from "@kwivajs/core";
import { dispatch } from "@kwivajs/jobs";

import { requireAppContext } from "#/app/context";
import { SendDigestJob } from "#/modules/desk/jobs/send-digest-job";
import { TicketService } from "#/modules/desk/services/ticket-service";
import { WorkspaceService } from "#/modules/workspace/services/workspace-service";
import { withApp } from "./with-app";

// DeskStatsCommand — `kwiva desk:stats --workspace=<slug> [--email=<to>]`.
// Boots the app so counts come from the same service (and cache) as the UI.
export const DeskStatsCommand = defineCommand({
  signature:
    "desk:stats {--workspace=acme-support : Workspace slug} {--email= : Also queue a digest to this address}",
  description: "Print help-desk ticket counts for a workspace",
  handle: async (ctx) => {
    const slug = String(ctx.options["workspace"] ?? "acme-support");
    await withApp(async () => {
      const context = requireAppContext();
      const workspace = await loadService(WorkspaceService, context).bySlug(
        slug
      );
      if (workspace === null) {
        throw new KwivaError("NOT_FOUND", `workspace "${slug}" not found`);
      }
      const summary = await loadService(TicketService, context).summary(
        workspace.id
      );
      const email =
        typeof ctx.options["email"] === "string"
          ? ctx.options["email"]
          : undefined;
      if (email !== undefined) {
        await dispatch(SendDigestJob, {
          email,
          workspaceId: workspace.id,
        });
      }
      ctx.io.json({ workspace: slug, summary, digest: email ?? null });
    });
  },
});
