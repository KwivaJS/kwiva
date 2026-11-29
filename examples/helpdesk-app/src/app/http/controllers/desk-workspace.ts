import { defineController } from "@kwiva/http";

import type { WorkspaceView } from "../../contracts";
import {
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
  RequireMembershipMiddleware,
  ResolveWorkspaceMiddleware,
} from "../../auth";
import { UpdateDeskWorkspace } from "../contracts/workspaces";
import { servicesOf, validationError } from "../helpers";

interface WorkspaceServiceWithUpdate {
  update(slug: string, name: string): Promise<WorkspaceView>;
}

/**
 * Workspace settings route. The explicit `name` pins the bound route id to
 * `DeskWorkspaceController.updateWorkspaces`: a trailing `:slug` would derive
 * the generic `update` verb, and a bare name would drop the controller prefix
 * (explicit names fully override the derived id).
 */
export const DeskWorkspaceController = defineController({
  prefix: "/api/desk",
  routes: (api) => {
    api.patch("/workspaces/:slug", {
      name: "DeskWorkspaceController.updateWorkspaces",
      contract: UpdateDeskWorkspace,
      permission: "workspaces.update",
      middleware: [
        LoadSessionMiddleware,
        EnsureAuthenticatedMiddleware,
        ResolveWorkspaceMiddleware,
        RequireMembershipMiddleware,
      ],
      summary: "Update workspace settings",
      handler: (ctx) => {
        const name = ctx.input.body.name;
        if (name.trim() === "") {
          validationError({ name: ["required"] });
        }
        const workspace = servicesOf(ctx)
          .WorkspaceService as unknown as WorkspaceServiceWithUpdate;
        return workspace.update(ctx.params.slug, name);
      },
    });
  },
});
