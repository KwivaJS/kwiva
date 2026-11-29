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
  servicesOf,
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
          servicesOf(ctx).TicketService.summary(requireWorkspaceId(ctx)),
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
          return servicesOf(ctx).TicketService.list(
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
          return servicesOf(ctx).TicketService.create({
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
          servicesOf(ctx).TicketService.assign(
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
          servicesOf(ctx).TicketService.setStatus(
            ctx.params.id,
            ctx.input.body.status
          ),
      });
    });
  },
});
