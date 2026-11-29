// Shared, engine-free wire contracts for the help-desk example.
//
// Services, controllers, pages, jobs, MCP tools and commands all speak these
// shapes. Pages import them as `type` only, so no data/auth engine reaches the
// browser bundle.

import type { User } from "@kwiva/core";

export type Role = "owner" | "agent" | "viewer";
export type TicketStatus = "open" | "pending" | "resolved" | "closed";
export type TicketPriority = "low" | "normal" | "high" | "urgent";

export interface WorkspaceView {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly settings: Record<string, unknown>;
}

export interface TicketView {
  readonly id: string;
  readonly workspaceId: string;
  readonly subject: string;
  readonly body: string;
  readonly status: TicketStatus;
  readonly priority: TicketPriority;
  readonly requesterId: string;
  readonly assigneeId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CommentView {
  readonly id: string;
  readonly ticketId: string;
  readonly userId: string;
  readonly body: string;
  readonly createdAt: string;
}

export interface AttachmentView {
  readonly id: string;
  readonly ticketId: string;
  readonly key: string;
  readonly mime: string;
  readonly size: number;
  readonly createdAt: string;
}

export interface ActivityView {
  readonly id: string;
  readonly workspaceId: string;
  readonly actorId: string;
  readonly action: string;
  readonly subjectType: string;
  readonly subjectId: string;
  readonly createdAt: string;
}

export interface TicketFilters {
  readonly status?: TicketStatus;
  readonly priority?: TicketPriority;
  readonly assigneeId?: string;
  readonly query?: string;
  readonly limit?: number;
  readonly cursor?: number;
}

export interface DeskSummary {
  readonly total: number;
  readonly open: number;
  readonly pending: number;
  readonly resolved: number;
  readonly closed: number;
  readonly byPriority: Record<TicketPriority, number>;
}

export interface SearchHitView {
  readonly id: string;
  readonly model: string;
  readonly score: number;
  readonly subject: string;
  readonly snippet?: string;
}

export interface CreateTicketInput {
  readonly workspaceId: string;
  readonly requesterId: string;
  readonly subject: string;
  readonly body: string;
  readonly priority: TicketPriority;
  readonly tags?: readonly string[];
}

export interface RegisterWorkspaceInput {
  readonly slug: string;
  readonly name: string;
  readonly ownerId: string;
}

// Service names are the discovery identities (const names ending in `Service`).
export interface TicketServiceApi {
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
}

export interface WorkspaceServiceApi {
  bySlug(slug: string): Promise<WorkspaceView | null>;
  register(input: RegisterWorkspaceInput): Promise<WorkspaceView>;
  update(slug: string, name: string): Promise<WorkspaceView>;
  memberRole(userId: string, workspaceId: string): Promise<Role | null>;
  assertMember(userId: string, workspaceId: string): Promise<Role>;
}

export interface ActivityServiceApi {
  record(input: {
    workspaceId: string;
    actorId: string;
    action: string;
    subjectType: string;
    subjectId: string;
  }): Promise<ActivityView>;
  list(workspaceId: string, limit?: number): Promise<ActivityView[]>;
}

export interface AttachmentServiceApi {
  upload(input: {
    ticketId: string;
    workspaceId: string;
    name: string;
    bytes: Uint8Array;
    mime: string;
  }): Promise<AttachmentView>;
  signedUrl(key: string): Promise<string>;
  list(ticketId: string): Promise<AttachmentView[]>;
  remove(id: string): Promise<void>;
}

export interface NotificationServiceApi {
  ticketCreated(
    ticket: TicketView,
    recipients: readonly string[]
  ): Promise<void>;
  ticketAssigned(ticket: TicketView, assigneeEmail: string): Promise<void>;
  digest(workspaceId: string, recipients: readonly string[]): Promise<void>;
}

/** `ctx.services` bag as seen by controllers, pages, jobs, MCP tools. */
export interface HelpdeskServices {
  TicketService: TicketServiceApi;
  WorkspaceService: WorkspaceServiceApi;
  ActivityService: ActivityServiceApi;
  AttachmentService: AttachmentServiceApi;
  NotificationService: NotificationServiceApi;
}

export interface HelpdeskUser extends User {
  readonly workspaceId?: string;
}
