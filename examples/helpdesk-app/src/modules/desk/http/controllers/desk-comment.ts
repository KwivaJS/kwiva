import { TicketService } from "#/modules/desk/services/ticket-service";
import { loadService } from "@kwivajs/core";
import { defineController } from "@kwivajs/http";

import {
  BindTicketMiddleware,
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
  ResolveWorkspaceMiddleware,
} from "#/app/auth/index";
import {
  CreateDeskComment,
  ListDeskComments,
} from "#/modules/desk/http/contracts/comments";
import {
  requireUser,
  requireWorkspaceId,
  validationError,
} from "#/app/http/helpers";

const middleware = [
  LoadSessionMiddleware,
  EnsureAuthenticatedMiddleware,
  ResolveWorkspaceMiddleware,
  BindTicketMiddleware,
];

/** Ticket discussion routes under `/api/desk`. */
export const DeskCommentController = defineController({
  prefix: "/api/desk",
  routes: (api) => {
    api.guard({ middleware }, (comments) => {
      comments.get("/tickets/:id/comments", {
        contract: ListDeskComments,
        permission: "tickets.read",
        summary: "List ticket comments",
        handler: (ctx) =>
          loadService(TicketService, ctx).comments(
            requireWorkspaceId(ctx),
            ctx.params.id
          ),
      });

      comments.post("/tickets/:id/comments", {
        contract: CreateDeskComment,
        permission: "tickets.comment",
        summary: "Comment on a ticket",
        handler: (ctx) => {
          const body = ctx.input.body.body;
          if (body.trim() === "") {
            validationError({ body: ["required"] });
          }
          return loadService(TicketService, ctx).addComment(
            requireWorkspaceId(ctx),
            ctx.params.id,
            requireUser(ctx).id,
            body
          );
        },
      });
    });
  },
});
