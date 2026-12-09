import { ActivityService } from "./activity-service";
import {
  defineService,
  getCache,
  loadService,
  type AppContext,
} from "@kwiva/core";

import type {
  CommentView,
  CreateTicketInput,
  DeskSummary,
  SearchHitView,
  TicketFilters,
  TicketPriority,
  TicketStatus,
  TicketView,
} from "../contracts";
import { Comment } from "../models/comment";
import { Tag } from "../models/tag";
import { Ticket } from "../models/ticket";
import { TicketTag } from "../models/ticket-tag";
import { inTenant, invalidateTickets, tenantIdOf, ticketTag } from "./scope";
import { searchTickets } from "./ticket-search";

interface TicketRow {
  id: string;
  workspaceId: string;
  subject: string;
  body: string;
  status: string;
  priority: string;
  requesterId: string;
  assigneeId: string | null;
  createdAt: unknown;
  updatedAt: unknown;
}

interface CommentRow {
  id: string;
  ticketId: string;
  userId: string;
  body: string;
  createdAt: unknown;
}

const toTicketView = (row: TicketRow): TicketView => ({
  id: row.id,
  workspaceId: row.workspaceId,
  subject: row.subject,
  body: row.body,
  status: row.status as TicketStatus,
  priority: row.priority as TicketPriority,
  requesterId: row.requesterId,
  assigneeId: row.assigneeId ?? null,
  createdAt: String(row.createdAt),
  updatedAt: String(row.updatedAt),
});

const toCommentView = (row: CommentRow): CommentView => ({
  id: row.id,
  ticketId: row.ticketId,
  userId: row.userId,
  body: row.body,
  createdAt: String(row.createdAt),
});

function activityOf(context: AppContext) {
  return loadService(ActivityService, context);
}

async function attachTags(
  ticketId: string,
  workspaceId: string,
  names: readonly string[]
): Promise<void> {
  for (const name of names) {
    let tag = await Tag.where("workspace_id", workspaceId)
      .where("name", name)
      .first();
    tag ??= await Tag.create({ workspaceId, name });
    const tagId = (tag as unknown as { id: string }).id;
    await TicketTag.create({ ticketId, tagId });
  }
}

async function changeTicket(
  context: AppContext,
  id: string,
  patch: Partial<TicketRow>,
  action: string
): Promise<TicketView> {
  const row = await Ticket.findOrFail(id);
  const before = toTicketView(row as unknown as TicketRow);
  await row.update(patch as never);
  const after = toTicketView({ ...(row as unknown as TicketRow), ...patch });
  await activityOf(context).record({
    workspaceId: before.workspaceId,
    actorId: before.assigneeId ?? before.requesterId,
    action,
    subjectType: "ticket",
    subjectId: before.id,
  });
  await invalidateTickets(before.workspaceId);
  return after;
}

/**
 * TicketService — all ticket reads/writes go through this API (pages, HTTP,
 * jobs, MCP). Tenant scope is re-entered explicitly because the HTTP pipeline
 * only re-enters the auth scope around handlers.
 */
export const TicketService = defineService<{
  summary(workspaceId: string): Promise<DeskSummary>;
  list(workspaceId: string, filters?: TicketFilters): Promise<TicketView[]>;
  byId(id: string): Promise<TicketView | null>;
  create(input: CreateTicketInput): Promise<TicketView>;
  assign(id: string, assigneeId: string | null): Promise<TicketView>;
  setStatus(id: string, status: TicketStatus): Promise<TicketView>;
  comments(ticketId: string): Promise<CommentView[]>;
  addComment(
    ticketId: string,
    userId: string,
    body: string
  ): Promise<CommentView>;
  search(
    workspaceId: string,
    query: string,
    options?: { limit?: number; cursor?: number }
  ): Promise<SearchHitView[]>;
}>(({ context }) => ({
  async summary(workspaceId: string): Promise<DeskSummary> {
    return inTenant(workspaceId, async () => {
      const statuses = ["open", "pending", "resolved", "closed"] as const;
      const priorities = ["low", "normal", "high", "urgent"] as const;
      const key = `tickets.summary.${workspaceId}`;
      const cached = await getCache().wrap(
        key,
        async () => {
          const counts = await Promise.all([
            Ticket.where("workspace_id", workspaceId).count(),
            ...statuses.map((status) =>
              Ticket.where("workspace_id", workspaceId)
                .where("status", status)
                .count()
            ),
            ...priorities.map((priority) =>
              Ticket.where("workspace_id", workspaceId)
                .where("priority", priority)
                .count()
            ),
          ]);
          const byStatus = statuses.map((_, index) => counts[index + 1] ?? 0);
          const byPriority = priorities.map(
            (_, index) => counts[index + 5] ?? 0
          );
          return {
            total: counts[0] ?? 0,
            open: byStatus[0] ?? 0,
            pending: byStatus[1] ?? 0,
            resolved: byStatus[2] ?? 0,
            closed: byStatus[3] ?? 0,
            byPriority: {
              low: byPriority[0] ?? 0,
              normal: byPriority[1] ?? 0,
              high: byPriority[2] ?? 0,
              urgent: byPriority[3] ?? 0,
            },
          } satisfies DeskSummary;
        },
        { tags: [ticketTag(workspaceId)] }
      );
      return cached as DeskSummary;
    });
  },

  async list(
    workspaceId: string,
    filters: TicketFilters = {}
  ): Promise<TicketView[]> {
    return inTenant(workspaceId, async () => {
      let query = Ticket.where("workspace_id", workspaceId);
      if (filters.status !== undefined)
        query = query.where("status", filters.status);
      if (filters.priority !== undefined)
        query = query.where("priority", filters.priority);
      if (filters.assigneeId !== undefined)
        query = query.where("assignee_id", filters.assigneeId);
      if (filters.cursor !== undefined) query = query.offset(filters.cursor);
      const rows = await query
        .limit(filters.limit ?? 50)
        .orderBy("created_at", "desc")
        .get();
      return rows.map((row) => toTicketView(row as unknown as TicketRow));
    });
  },

  async byId(id: string): Promise<TicketView | null> {
    const tenantId = tenantIdOf();
    const row = await (tenantId === undefined
      ? Ticket.find(id)
      : Ticket.where("workspace_id", tenantId).where("id", id).first());
    return row === null ? null : toTicketView(row as unknown as TicketRow);
  },

  async create(input: CreateTicketInput): Promise<TicketView> {
    return inTenant(input.workspaceId, async () => {
      const row = await Ticket.create({
        workspaceId: input.workspaceId,
        requesterId: input.requesterId,
        subject: input.subject,
        body: input.body,
        priority: input.priority,
        status: "open",
      });
      const view = toTicketView(row as unknown as TicketRow);
      await attachTags(view.id, input.workspaceId, input.tags ?? []);
      await activityOf(context).record({
        workspaceId: input.workspaceId,
        actorId: input.requesterId,
        action: "ticket.created",
        subjectType: "ticket",
        subjectId: view.id,
      });
      await invalidateTickets(input.workspaceId);
      return view;
    });
  },

  async assign(id: string, assigneeId: string | null): Promise<TicketView> {
    return changeTicket(context, id, { assigneeId }, "ticket.assigned");
  },

  async setStatus(id: string, status: TicketStatus): Promise<TicketView> {
    return changeTicket(context, id, { status }, "ticket.status-changed");
  },

  async comments(ticketId: string): Promise<CommentView[]> {
    const tenantId = tenantIdOf();
    let query = Comment.where("ticket_id", ticketId);
    if (tenantId !== undefined) query = query.where("workspace_id", tenantId);
    const rows = await query.orderBy("created_at", "asc").get();
    return rows.map((row) => toCommentView(row as unknown as CommentRow));
  },

  async addComment(
    ticketId: string,
    userId: string,
    body: string
  ): Promise<CommentView> {
    const ticket = await Ticket.find(ticketId);
    const workspaceId =
      (ticket as unknown as TicketRow | null)?.workspaceId ?? "";
    const row = await Comment.tenant(workspaceId).create({
      ticketId,
      userId,
      body,
      workspaceId,
    });
    const view = toCommentView(row as unknown as CommentRow);
    await activityOf(context).record({
      workspaceId,
      actorId: userId,
      action: "ticket.commented",
      subjectType: "ticket",
      subjectId: ticketId,
    });
    return view;
  },

  async search(
    workspaceId: string,
    query: string,
    options: { limit?: number; cursor?: number } = {}
  ): Promise<SearchHitView[]> {
    return inTenant(workspaceId, () =>
      searchTickets(workspaceId, query, options)
    );
  },
}));
