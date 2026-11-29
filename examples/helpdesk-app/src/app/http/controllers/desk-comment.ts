import { defineController } from "@kwiva/http";

import {
  BindTicketMiddleware,
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
  ResolveWorkspaceMiddleware,
} from "../../auth";
import { CreateDeskComment, ListDeskComments } from "../contracts/comments";
import { requireUser, servicesOf, validationError } from "../helpers";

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
        handler: (ctx) => servicesOf(ctx).TicketService.comments(ctx.params.id),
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
          return servicesOf(ctx).TicketService.addComment(
            ctx.params.id,
            requireUser(ctx).id,
            body
          );
        },
      });
    });
  },
});
