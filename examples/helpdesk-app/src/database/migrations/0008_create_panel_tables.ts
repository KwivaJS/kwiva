import { defineMigration } from "@kwivajs/data";

/**
 * Panel's internal tables (preferences, saved views, notifications, action
 * requests, dashboards, settings, revisions, comments, attachments,
 * subscriptions, shares) plus the `audit_events` table owned by
 * `@kwivajs/audit`.
 *
 * Static DDL generated from the Panel model IR. Model-derived ops
 * (`createTableForModel`) need the exact module instance the boot seam bound,
 * which app migrations do not share; a migration is immutable once applied,
 * so the frozen schema is the right shape here.
 */
export const createPanelTables = defineMigration(
  "0008_create_panel_tables",
  (db) => {
    db.createTable("audit_events", (t) => {
      t.addColumn("tenant_id", (c) => c.string());
      t.addColumn("actor", (c) => c.string());
      t.addColumn("action", (c) => c.string());
      t.addColumn("subject_type", (c) => c.string());
      t.addColumn("subject_id", (c) => c.string().nullable());
      t.addColumn("changes", (c) => c.json().nullable());
      t.addColumn("request_id", (c) => c.string().nullable());
      t.addColumn("ip", (c) => c.string().nullable());
      t.addColumn("user_agent", (c) => c.text().nullable());
      t.addColumn("at", (c) => c.timestamp());
      t.addColumn("seq", (c) => c.integer());
      t.addColumn("prev_hash", (c) => c.string());
      t.addColumn("hash", (c) => c.string());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_preferences", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("user_id", (c) => c.string());
      t.addColumn("key", (c) => c.string());
      t.addColumn("value", (c) => c.json());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_saved_views", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("user_id", (c) => c.string());
      t.addColumn("resource", (c) => c.string());
      t.addColumn("name", (c) => c.string());
      t.addColumn("query", (c) => c.json());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_notifications", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("user_id", (c) => c.string());
      t.addColumn("kind", (c) => c.string());
      t.addColumn("title", (c) => c.string());
      t.addColumn("body", (c) => c.text().nullable());
      t.addColumn("read_at", (c) => c.timestamp().nullable());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_action_requests", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("action", (c) => c.string());
      t.addColumn("actor", (c) => c.string());
      t.addColumn("payload", (c) => c.json());
      t.addColumn("status", (c) => c.string());
      t.addColumn("result", (c) => c.json().nullable());
      t.addColumn("idempotency_key", (c) => c.string().nullable());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_dashboards", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("user_id", (c) => c.string());
      t.addColumn("name", (c) => c.string());
      t.addColumn("layout", (c) => c.json());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_settings", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("scope", (c) => c.string());
      t.addColumn("key", (c) => c.string());
      t.addColumn("value", (c) => c.json());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_revisions", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("resource", (c) => c.string());
      t.addColumn("resource_id", (c) => c.string());
      t.addColumn("author", (c) => c.string());
      t.addColumn("snapshot", (c) => c.json());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_comments", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("resource", (c) => c.string());
      t.addColumn("resource_id", (c) => c.string());
      t.addColumn("author", (c) => c.string());
      t.addColumn("body", (c) => c.text());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_attachments", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("resource", (c) => c.string());
      t.addColumn("resource_id", (c) => c.string());
      t.addColumn("name", (c) => c.string());
      t.addColumn("path", (c) => c.string());
      t.addColumn("size", (c) => c.integer());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_subscriptions", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("resource", (c) => c.string());
      t.addColumn("resource_id", (c) => c.string());
      t.addColumn("user_id", (c) => c.string());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_shares", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("resource", (c) => c.string());
      t.addColumn("resource_id", (c) => c.string());
      t.addColumn("token_hash", (c) => c.string());
      t.addColumn("expires_at", (c) => c.timestamp().nullable());
      t.addColumn("revoked_at", (c) => c.timestamp().nullable());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_imports", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("resource", (c) => c.string());
      t.addColumn("actor", (c) => c.string());
      t.addColumn("status", (c) => c.string());
      t.addColumn("rows", (c) => c.json().nullable());
      t.addColumn("errors", (c) => c.json().nullable());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
    db.createTable("panel_exports", (t) => {
      t.addColumn("tenant_id", (c) => c.string().nullable());
      t.addColumn("resource", (c) => c.string());
      t.addColumn("actor", (c) => c.string());
      t.addColumn("status", (c) => c.string());
      t.addColumn("path", (c) => c.string().nullable());
      t.addColumn("token_hash", (c) => c.string().nullable());
      t.addColumn("id", (c) => c.uuid().primary().unique());
      t.addColumn("created_at", (c) => c.timestamp());
      t.addColumn("updated_at", (c) => c.timestamp());
    });
  },
  (db) => {
    db.dropTable("panel_exports");
    db.dropTable("panel_imports");
    db.dropTable("panel_shares");
    db.dropTable("panel_subscriptions");
    db.dropTable("panel_attachments");
    db.dropTable("panel_comments");
    db.dropTable("panel_revisions");
    db.dropTable("panel_settings");
    db.dropTable("panel_dashboards");
    db.dropTable("panel_action_requests");
    db.dropTable("panel_notifications");
    db.dropTable("panel_saved_views");
    db.dropTable("panel_preferences");
    db.dropTable("audit_events");
  }
);
