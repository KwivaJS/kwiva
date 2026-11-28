import { createWorkspacesUsersMemberships } from "./0001_create_workspaces_users_memberships";
import { createTicketsCommentsAttachments } from "./0002_create_tickets_comments_attachments";
import { createTagsTicketTagsActivities } from "./0003_create_tags_ticket_tags_activities";

/** Ordered migrations (the CLI discovers this list). */
export const migrations = [
  createWorkspacesUsersMemberships,
  createTicketsCommentsAttachments,
  createTagsTicketTagsActivities,
];
