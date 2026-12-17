import { defineMigration } from "@kwivajs/data";

/**
 * Credentials moved to Better Auth (`user`/`account` tables). The app's
 * `users` table is a profile directory and must never hold password hashes.
 */
export const dropProfilePasswordColumns = defineMigration(
  "0007_drop_profile_password_columns",
  (db) => {
    db.dropColumn("users", "password_hash");
    db.dropColumn("users", "password");
  },
  (db) => {
    db.addColumn("users", (t) => {
      t.addColumn("password_hash", (c) => c.string().nullable());
      t.addColumn("password", (c) => c.string().nullable());
    });
  }
);
