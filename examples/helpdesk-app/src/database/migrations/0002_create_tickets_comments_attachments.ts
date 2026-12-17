import { defineMigration } from "@kwivajs/data";

/** Desk records, discussion and upload metadata. */
export const createTicketsCommentsAttachments = defineMigration(
  "0002_create_tickets_comments_attachments",
  (db) => {
    db.createTable("tickets", (t) => {
      t.id();
      t.addColumn("workspace_id", (c) => c.uuid().references("workspaces"));
      t.addColumn("subject", (c) => c.string());
      t.addColumn("body", (c) => c.text());
      t.addColumn("status", (c) =>
        c.enum("open", "pending", "resolved", "closed").default("open")
      );
      t.addColumn("priority", (c) =>
        c.enum("low", "normal", "high", "urgent").default("normal")
      );
      t.addColumn("requester_id", (c) => c.uuid().references("users"));
      t.addColumn("assignee_id", (c) =>
        c.uuid().nullable().references("users")
      );
      t.timestamps();
      t.softDeletes();
    });
    db.addIndex("tickets", ["workspace_id", "status"]);

    db.createTable("comments", (t) => {
      t.id();
      t.addColumn("ticket_id", (c) => c.uuid().references("tickets"));
      t.addColumn("user_id", (c) => c.uuid().references("users"));
      t.addColumn("workspace_id", (c) =>
        c.uuid().nullable().references("workspaces")
      );
      t.addColumn("body", (c) => c.text());
      t.timestamps();
    });

    db.createTable("attachments", (t) => {
      t.id();
      t.addColumn("ticket_id", (c) => c.uuid().references("tickets"));
      t.addColumn("uploader_id", (c) =>
        c.uuid().nullable().references("users")
      );
      t.addColumn("workspace_id", (c) =>
        c.uuid().nullable().references("workspaces")
      );
      t.addColumn("key", (c) => c.string());
      t.addColumn("mime", (c) => c.string());
      t.addColumn("size", (c) => c.integer());
      t.timestamps();
      t.softDeletes();
    });
  },
  (db) => {
    db.dropTable("attachments");
    db.dropTable("comments");
    db.dropTable("tickets");
  }
);
