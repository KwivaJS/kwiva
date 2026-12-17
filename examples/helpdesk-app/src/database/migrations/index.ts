import { createWorkspacesUsersMemberships } from "./0001_create_workspaces_users_memberships";
import { createTicketsCommentsAttachments } from "./0002_create_tickets_comments_attachments";
import { createTagsTicketTagsActivities } from "./0003_create_tags_ticket_tags_activities";
import { addAttachmentName } from "./0004_add_attachment_name";
import { addCommentSearch } from "./0005_add_comment_search";
import { createBetterAuthTables } from "./0006_create_better_auth_tables";
import { dropProfilePasswordColumns } from "./0007_drop_profile_password_columns";
import { createPanelTables } from "./0008_create_panel_tables";
import { createNotificationsTable } from "./0009_create_notifications_table";

/** Ordered migrations (the CLI discovers this list). */
export const migrations = [
  createWorkspacesUsersMemberships,
  createTicketsCommentsAttachments,
  createTagsTicketTagsActivities,
  addAttachmentName,
  addCommentSearch,
  createBetterAuthTables,
  dropProfilePasswordColumns,
  createPanelTables,
  createNotificationsTable,
];
