import { authorizeGate } from "@kwivajs/auth";
import { loadService } from "@kwivajs/core";
import { defineController } from "@kwivajs/http";

import {
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
  RequireMembershipMiddleware,
  ResolveWorkspaceMiddleware,
  workspaceRoleOf,
} from "#/app/auth/index";
import { OwnerGate } from "#/modules/workspace/policies/workspace-role";
import { WorkspaceService } from "#/modules/workspace/services/workspace-service";
import {
  CreateDeskWorkspace,
  UpdateDeskWorkspace,
} from "#/modules/workspace/http/contracts/workspaces";
import { requireUser, validationError } from "#/app/http/helpers";

/**
 * Workspace routes. Creation needs only a session; settings need membership
 * plus the owner gate (role resolved by `ResolveWorkspaceMiddleware`).
 */
export const DeskWorkspaceController = defineController({
  prefix: "/api/desk",
  routes: (api) => {
    api.guard(
      { middleware: [LoadSessionMiddleware, EnsureAuthenticatedMiddleware] },
      (workspaces) => {
        workspaces.post("/workspaces", {
          contract: CreateDeskWorkspace,
          permission: "workspaces.create",
          summary: "Create a workspace",
          handler: (ctx) =>
            loadService(WorkspaceService, ctx).register({
              name: ctx.input.body.name,
              slug: ctx.input.body.slug,
              ownerId: requireUser(ctx).id,
            }),
        });
      }
    );

    api.patch("/workspaces/:slug", {
      name: "workspace.DeskWorkspaceController.updateWorkspaces",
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
        authorizeGate(OwnerGate, ctx.user, {
          role: workspaceRoleOf(ctx),
        });
        return loadService(WorkspaceService, ctx).update(ctx.params.slug, name);
      },
    });
  },
});
