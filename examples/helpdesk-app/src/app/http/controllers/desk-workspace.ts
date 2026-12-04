import { WorkspaceService } from "../../services/workspace-service";
import { loadService } from "@kwiva/core";
import { defineController } from "@kwiva/http";

import {
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
  RequireMembershipMiddleware,
  ResolveWorkspaceMiddleware,
} from "../../auth";
import { UpdateDeskWorkspace } from "../contracts/workspaces";
import { validationError } from "../helpers";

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
        const workspace = loadService(WorkspaceService, ctx);
        return workspace.update(ctx.params.slug, name);
      },
    });
  },
});
