import { defineMigration } from "@kwivajs/data";

/** Tenant roots, identities and memberships (columns mirror the model IRs). */
export const createWorkspacesUsersMemberships = defineMigration(
  "0001_create_workspaces_users_memberships",
  (db) => {
    db.createTable("users", (t) => {
      t.id();
      t.addColumn("email", (c) => c.string().unique());
      t.addColumn("name", (c) => c.string());
      t.addColumn("password_hash", (c) => c.string().nullable());
      t.addColumn("password", (c) => c.string().nullable());
      t.timestamps();
    });
    db.createTable("workspaces", (t) => {
      t.id();
      t.addColumn("slug", (c) => c.string().unique());
      t.addColumn("name", (c) => c.string());
      t.addColumn("settings", (c) => c.json().default("{}"));
      t.addColumn("owner_id", (c) => c.uuid().nullable().references("users"));
      t.timestamps();
    });
    db.createTable("memberships", (t) => {
      t.id();
      t.addColumn("workspace_id", (c) => c.uuid().references("workspaces"));
      t.addColumn("user_id", (c) => c.uuid().references("users"));
      t.addColumn("role", (c) =>
        c.enum("owner", "agent", "viewer").default("viewer")
      );
      t.timestamps();
    });
    db.addIndex("memberships", ["workspace_id", "user_id"], true);
  },
  (db) => {
    db.dropTable("memberships");
    db.dropTable("workspaces");
    db.dropTable("users");
  }
);
