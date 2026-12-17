import { defineMigration } from "@kwivajs/data";
import type { ModelSearchField } from "@kwivajs/core";

/** Weighted FTS declaration shared by the Ticket model and this migration. */
const ticketSearchFields: ModelSearchField[] = [
  { field: "subject", weight: "A" },
  { field: "body", weight: "B" },
];

/** Labels, their pivot, the activity feed, and the tickets FTS index. */
export const createTagsTicketTagsActivities = defineMigration(
  "0003_create_tags_ticket_tags_activities",
  (db) => {
    db.createTable("tags", (t) => {
      t.id();
      t.addColumn("workspace_id", (c) =>
        c.uuid().nullable().references("workspaces")
      );
      t.addColumn("name", (c) => c.string());
      t.timestamps();
    });
    db.addIndex("tags", ["workspace_id", "name"], true);

    db.createTable("ticket_tags", (t) => {
      t.id();
      t.addColumn("ticket_id", (c) => c.uuid().references("tickets"));
      t.addColumn("tag_id", (c) => c.uuid().references("tags"));
    });
    db.addIndex("ticket_tags", ["ticket_id", "tag_id"], true);

    db.createTable("activities", (t) => {
      t.id();
      t.addColumn("workspace_id", (c) => c.uuid().references("workspaces"));
      t.addColumn("actor_id", (c) => c.uuid().references("users"));
      t.addColumn("action", (c) => c.string());
      t.addColumn("subject_type", (c) => c.string());
      t.addColumn("subject_id", (c) => c.string());
      t.addColumn("meta", (c) => c.json().default("{}"));
      t.addColumn("created_by", (c) => c.uuid().nullable());
      t.addColumn("updated_by", (c) => c.uuid().nullable());
      t.timestamps();
    });

    db.searchable("tickets", ticketSearchFields, { language: "english" });
  },
  (db) => {
    db.dropColumn("tickets", "search_vector");
    db.dropTable("activities");
    db.dropTable("ticket_tags");
    db.dropTable("tags");
  }
);
