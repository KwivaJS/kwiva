import { TicketService } from "../../services/ticket-service";
import { loadService } from "@kwiva/core";
import { defineController } from "@kwiva/http";

import {
  BindTicketMiddleware,
  EnsureAuthenticatedMiddleware,
  LoadSessionMiddleware,
  RequireMembershipMiddleware,
  ResolveWorkspaceMiddleware,
} from "../../auth";
import type { TicketFilters } from "../../contracts";
import {
  numeric,
  requireUser,
  requireWorkspaceId,
  validationError,
} from "../helpers";
import {
  AssignDeskTicket,
  CreateDeskTicket,
  DeskSummary,
  ListDeskTickets,
  SetDeskTicketStatus,
} from "../contracts/tickets";

const base = [
  LoadSessionMiddleware,
  EnsureAuthenticatedMiddleware,
  ResolveWorkspaceMiddleware,
];
const elevated = [...base, RequireMembershipMiddleware];

/** Desk ticket workflow routes (kept off the auto REST `/api/tickets` surface). */
export const DeskTicketController = defineController({
  prefix: "/api/desk",
  routes: (api) => {
    api.guard({ middleware: base }, (tickets) => {
      tickets.get("/summary", {
        contract: DeskSummary,
        permission: "tickets.list",
        summary: "Workspace ticket summary",
        handler: (ctx) =>
          loadService(TicketService, ctx).summary(requireWorkspaceId(ctx)),
      });

      tickets.get("/tickets", {
        contract: ListDeskTickets,
        permission: "tickets.list",
        summary: "List workspace tickets",
        handler: (ctx) => {
          const query = ctx.input.query;
          const filters: TicketFilters = {
            status: query.status,
            priority: query.priority,
            assigneeId: query.assigneeId,
            query: query.query,
            limit: numeric(query.limit),
            cursor: numeric(query.cursor),
          };
          return loadService(TicketService, ctx).list(
            requireWorkspaceId(ctx),
            filters
          );
        },
      });

      tickets.post("/tickets", {
        contract: CreateDeskTicket,
        permission: "tickets.create",
        summary: "Open a ticket",
        handler: (ctx) => {
          const body = ctx.input.body;
          if (body.subject.trim() === "" || body.body.trim() === "") {
            validationError({ subject: ["required"], body: ["required"] });
          }
          return loadService(TicketService, ctx).create({
            workspaceId: requireWorkspaceId(ctx),
            requesterId: requireUser(ctx).id,
            subject: body.subject,
            body: body.body,
            priority: body.priority,
            tags: body.tags ?? [],
          });
        },
      });
    });

    api.guard({ middleware: elevated }, (tickets) => {
      tickets.post("/tickets/:id/assign", {
        contract: AssignDeskTicket,
        permission: "tickets.assign",
        middleware: [BindTicketMiddleware],
        summary: "Assign a ticket",
        handler: (ctx) =>
          loadService(TicketService, ctx).assign(
            ctx.params.id,
            ctx.input.body.assigneeId
          ),
      });

      tickets.post("/tickets/:id/status", {
        contract: SetDeskTicketStatus,
        permission: "tickets.update",
        middleware: [BindTicketMiddleware],
        summary: "Move a ticket to another status",
        handler: (ctx) =>
          loadService(TicketService, ctx).setStatus(
            ctx.params.id,
            ctx.input.body.status
          ),
      });
    });
  },
});
