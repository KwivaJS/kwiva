import { defineContract, v } from "@kwivajs/http";

const TicketStatusSchema = v.picklist([
  "open",
  "pending",
  "resolved",
  "closed",
]);
const TicketPrioritySchema = v.picklist(["low", "normal", "high", "urgent"]);

export const TicketViewSchema = v.object({
  id: v.string(),
  workspaceId: v.string(),
  subject: v.string(),
  body: v.string(),
  status: TicketStatusSchema,
  priority: TicketPrioritySchema,
  requesterId: v.string(),
  assigneeId: v.nullable(v.string()),
  createdAt: v.string(),
  updatedAt: v.string(),
});

export const DeskSummarySchema = v.object({
  total: v.number(),
  open: v.number(),
  pending: v.number(),
  resolved: v.number(),
  closed: v.number(),
  byPriority: v.object({
    low: v.number(),
    normal: v.number(),
    high: v.number(),
    urgent: v.number(),
  }),
});

const ListTicketsQuery = v.object({
  status: v.optional(TicketStatusSchema),
  priority: v.optional(TicketPrioritySchema),
  assigneeId: v.optional(v.string()),
  query: v.optional(v.string()),
  limit: v.optional(v.string()),
  cursor: v.optional(v.string()),
});

const CreateTicketBody = v.object({
  subject: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
  body: v.pipe(v.string(), v.minLength(1)),
  priority: TicketPrioritySchema,
  tags: v.optional(v.array(v.string())),
});

const AssignTicketBody = v.object({
  assigneeId: v.nullable(v.string()),
});

const StatusTicketBody = v.object({ status: TicketStatusSchema });

const TicketParams = v.object({ id: v.string() });

export const DeskSummary = defineContract({
  response: { schema: DeskSummarySchema },
});

export const ListDeskTickets = defineContract({
  request: { query: ListTicketsQuery },
  response: { schema: v.array(TicketViewSchema) },
});

export const CreateDeskTicket = defineContract({
  request: { body: CreateTicketBody },
  response: { schema: TicketViewSchema, status: 201 },
});

export const AssignDeskTicket = defineContract({
  request: { params: TicketParams, body: AssignTicketBody },
  response: { schema: TicketViewSchema },
});

export const SetDeskTicketStatus = defineContract({
  request: { params: TicketParams, body: StatusTicketBody },
  response: { schema: TicketViewSchema },
});

export const GetDeskTicket = defineContract({
  request: { params: TicketParams },
  response: { schema: TicketViewSchema },
});
