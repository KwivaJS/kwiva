import { emit } from "@kwivajs/events";
import { audit } from "@kwivajs/audit";
import { KwivaError, NotFoundError } from "@kwivajs/core";
import { defineService, getCache } from "@kwivajs/core";
import { transaction } from "@kwivajs/data";

import type {
  CommentView,
  CreateTicketInput,
  DeskSummary,
  SearchHitView,
  TicketFilters,
  TicketPriority,
  TicketStatus,
  TicketView,
} from "#/app/contracts";
import { Comment } from "#/modules/desk/models/comment";
import { Membership } from "#/modules/workspace/models/membership";
import { Tag } from "#/modules/desk/models/tag";
import { Ticket } from "#/modules/desk/models/ticket";
import { TicketTag } from "#/modules/desk/models/ticket-tag";
import { TicketAssignedEvent } from "#/modules/desk/events/ticket-assigned";
import { TicketCommentedEvent } from "#/modules/desk/events/ticket-commented";
import { TicketCreatedEvent } from "#/modules/desk/events/ticket-created";
import { TicketPriorityChangedEvent } from "#/modules/desk/events/ticket-priority-changed";
import { TicketStatusChangedEvent } from "#/modules/desk/events/ticket-status-changed";
import { inTenant, ticketTag } from "./scope";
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

/** Columns a ticket mutation may touch (never id/tenant/system fields). */
type TicketPatch = {
  status?: TicketStatus;
  priority?: TicketPriority;
  assigneeId?: string | null;
};

const iso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value);

const toTicketView = (row: TicketRow): TicketView => ({
  id: row.id,
  workspaceId: row.workspaceId,
  subject: row.subject,
  body: row.body,
  status: row.status as TicketStatus,
  priority: row.priority as TicketPriority,
  requesterId: row.requesterId,
  assigneeId: row.assigneeId ?? null,
  createdAt: iso(row.createdAt),
  updatedAt: iso(row.updatedAt),
});

const toCommentView = (row: CommentRow): CommentView => ({
  id: row.id,
  ticketId: row.ticketId,
  userId: row.userId,
  body: row.body,
  createdAt: iso(row.createdAt),
});

/** Membership is the tenancy authority, not a caller-supplied id. */
async function assertMember(
  workspaceId: string,
  userId: string
): Promise<void> {
  const row = await Membership.where("workspace_id", workspaceId)
    .where("user_id", userId)
    .first();
  if (row === null) {
    throw new KwivaError("FORBIDDEN", "not a member of this workspace");
  }
}

/** A ticket visible in the given workspace, or a masked 404. */
async function ticketInWorkspace(
  workspaceId: string,
  id: string
): Promise<TicketRow> {
  const row = await Ticket.where("workspace_id", workspaceId)
    .where("id", id)
    .first();
  if (row === null) throw new NotFoundError(`ticket "${id}" not found`);
  return row as unknown as TicketRow;
}

async function attachTags(
  ticketId: string,
  workspaceId: string,
  names: readonly string[]
): Promise<void> {
  const seen = new Set<string>();
  for (const raw of names) {
    const name = raw.trim().toLowerCase();
    if (name === "" || seen.has(name)) continue;
    seen.add(name);
    let tag = await Tag.where("workspace_id", workspaceId)
      .where("name", name)
      .first();
    tag ??= await Tag.create({ workspaceId, name });
    const tagId = (tag as unknown as { id: string }).id;
    const pivot = await TicketTag.where("ticket_id", ticketId)
      .where("tag_id", tagId)
      .first();
    if (pivot === null) await TicketTag.create({ ticketId, tagId });
  }
}

async function changeTicket(
  workspaceId: string,
  id: string,
  patch: TicketPatch,
  onChanged: (before: TicketView, after: TicketView) => Promise<void>
): Promise<TicketView> {
  return inTenant(workspaceId, async () => {
    const row = await Ticket.where("workspace_id", workspaceId)
      .where("id", id)
      .first();
    if (row === null) throw new NotFoundError(`ticket "${id}" not found`);
    const before = toTicketView(row as unknown as TicketRow);
    if (patch.assigneeId !== undefined) {
      row.associate("assignee", patch.assigneeId);
    }
    const scalars: { status?: TicketStatus; priority?: TicketPriority } = {
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
    };
    if (Object.keys(scalars).length > 0) {
      await row.update(scalars);
    } else if (patch.assigneeId !== undefined) {
      await row.save();
    }
    const updated = await row.refresh();
    const after = toTicketView(updated as unknown as TicketRow);
    await onChanged(before, after);
    return after;
  });
}

/**
 * TicketService — all ticket reads/writes go through this API (pages, HTTP,
 * jobs, MCP). Every method takes its workspace explicitly and re-enters the
 * tenant scope, so a handler can never inherit (or lose) the caller's scope.
 * Persistence emits domain events; listeners own activity, cache, mail and
 * broadcast side effects.
 */
export const TicketService = defineService<{
  summary(workspaceId: string): Promise<DeskSummary>;
  list(workspaceId: string, filters?: TicketFilters): Promise<TicketView[]>;
  byId(workspaceId: string, id: string): Promise<TicketView | null>;
  create(input: CreateTicketInput): Promise<TicketView>;
  assign(
    workspaceId: string,
    id: string,
    assigneeId: string | null,
    actorId: string
  ): Promise<TicketView>;
  setStatus(
    workspaceId: string,
    id: string,
    status: TicketStatus,
    actorId: string
  ): Promise<TicketView>;
  setPriority(
    workspaceId: string,
    id: string,
    priority: TicketPriority,
    actorId: string
  ): Promise<TicketView>;
  comments(workspaceId: string, ticketId: string): Promise<CommentView[]>;
  addComment(
    workspaceId: string,
    ticketId: string,
    userId: string,
    body: string
  ): Promise<CommentView>;
  search(
    workspaceId: string,
    query: string,
    options?: { limit?: number; cursor?: number }
  ): Promise<SearchHitView[]>;
}>(() => ({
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
      // `query` is the free-text filter: run it through Postgres FTS so it
      // ranks like the search endpoint instead of being silently ignored.
      if (filters.query !== undefined && filters.query.trim() !== "") {
        query = query.search(filters.query.trim());
      }
      if (filters.cursor !== undefined) query = query.offset(filters.cursor);
      const rows = await query
        .limit(filters.limit ?? 50)
        .orderBy("created_at", "desc")
        .get();
      return rows.map((row) => toTicketView(row as unknown as TicketRow));
    });
  },

  async byId(workspaceId: string, id: string): Promise<TicketView | null> {
    return inTenant(workspaceId, async () => {
      const row = await Ticket.where("workspace_id", workspaceId)
        .where("id", id)
        .first();
      return row === null ? null : toTicketView(row as unknown as TicketRow);
    });
  },

  async create(input: CreateTicketInput): Promise<TicketView> {
    return inTenant(input.workspaceId, async () => {
      await assertMember(input.workspaceId, input.requesterId);
      const view = await transaction(async () => {
        const row = await Ticket.create({
          workspaceId: input.workspaceId,
          requesterId: input.requesterId,
          subject: input.subject.trim(),
          body: input.body.trim(),
          priority: input.priority,
          status: "open",
        });
        const created = toTicketView(row as unknown as TicketRow);
        await attachTags(created.id, input.workspaceId, input.tags ?? []);
        return created;
      });
      await emit(TicketCreatedEvent, {
        id: view.id,
        workspaceId: view.workspaceId,
        subject: view.subject,
        body: view.body,
        priority: view.priority,
        requesterId: view.requesterId,
        assigneeId: view.assigneeId,
        actorId: input.requesterId,
        createdAt: view.createdAt,
      });
      await audit({
        action: "ticket.created",
        subject: { type: "Ticket", id: view.id },
        changes: { status: ["", view.status], priority: ["", view.priority] },
        actor: input.requesterId,
        tenantId: view.workspaceId,
      });
      return view;
    });
  },

  async assign(
    workspaceId: string,
    id: string,
    assigneeId: string | null,
    actorId: string
  ): Promise<TicketView> {
    if (assigneeId !== null) await assertMember(workspaceId, assigneeId);
    return changeTicket(
      workspaceId,
      id,
      { assigneeId },
      async (before, after) => {
        await emit(TicketAssignedEvent, {
          ticketId: after.id,
          workspaceId: after.workspaceId,
          subject: after.subject,
          assigneeId: after.assigneeId,
          previousAssigneeId: before.assigneeId,
          requesterId: after.requesterId,
          actorId,
          assignedAt: after.updatedAt,
        });
        await audit({
          action: "ticket.assigned",
          subject: { type: "Ticket", id: after.id },
          changes: { assigneeId: [before.assigneeId, after.assigneeId] },
          actor: actorId,
          tenantId: after.workspaceId,
        });
      }
    );
  },

  async setStatus(
    workspaceId: string,
    id: string,
    status: TicketStatus,
    actorId: string
  ): Promise<TicketView> {
    return changeTicket(workspaceId, id, { status }, async (before, after) => {
      if (before.status === after.status) return;
      await emit(TicketStatusChangedEvent, {
        ticketId: after.id,
        workspaceId: after.workspaceId,
        subject: after.subject,
        from: before.status,
        to: after.status,
        actorId,
        requesterId: after.requesterId,
        assigneeId: after.assigneeId,
        changedAt: after.updatedAt,
      });
      await audit({
        action: "ticket.status-changed",
        subject: { type: "Ticket", id: after.id },
        changes: { status: [before.status, after.status] },
        actor: actorId,
        tenantId: after.workspaceId,
      });
    });
  },

  async setPriority(
    workspaceId: string,
    id: string,
    priority: TicketPriority,
    actorId: string
  ): Promise<TicketView> {
    return changeTicket(
      workspaceId,
      id,
      { priority },
      async (before, after) => {
        if (before.priority === after.priority) return;
        await emit(TicketPriorityChangedEvent, {
          ticketId: after.id,
          workspaceId: after.workspaceId,
          subject: after.subject,
          from: before.priority,
          to: after.priority,
          actorId,
          changedAt: after.updatedAt,
        });
        await audit({
          action: "ticket.priority-changed",
          subject: { type: "Ticket", id: after.id },
          changes: { priority: [before.priority, after.priority] },
          actor: actorId,
          tenantId: after.workspaceId,
        });
      }
    );
  },

  async comments(
    workspaceId: string,
    ticketId: string
  ): Promise<CommentView[]> {
    return inTenant(workspaceId, async () => {
      await ticketInWorkspace(workspaceId, ticketId);
      const rows = await Comment.where("ticket_id", ticketId)
        .orderBy("created_at", "asc")
        .get();
      return rows.map((row) => toCommentView(row as unknown as CommentRow));
    });
  },

  async addComment(
    workspaceId: string,
    ticketId: string,
    userId: string,
    body: string
  ): Promise<CommentView> {
    return inTenant(workspaceId, async () => {
      const ticket = await ticketInWorkspace(workspaceId, ticketId);
      await assertMember(workspaceId, userId);
      const row = await Comment.tenant(workspaceId).create({
        ticketId,
        userId,
        body,
        workspaceId,
      });
      const view = toCommentView(row as unknown as CommentRow);
      await emit(TicketCommentedEvent, {
        id: view.id,
        ticketId,
        workspaceId,
        subject: ticket.subject,
        userId,
        body: view.body,
        assigneeId: ticket.assigneeId,
        requesterId: ticket.requesterId,
        createdAt: view.createdAt,
      });
      return view;
    });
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
