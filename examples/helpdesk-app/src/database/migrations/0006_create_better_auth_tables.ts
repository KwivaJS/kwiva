import { defineMigration } from "@kwivajs/data";

/**
 * Better Auth's core schema (`user`, `session`, `account`, `verification`).
 * BA owns these tables; the app's `users` table is a profile directory keyed
 * by the same id. Column names are BA's camelCase contract.
 */
export const createBetterAuthTables = defineMigration(
  "0006_create_better_auth_tables",
  (db) => {
    db.createTable("user", (t) => {
      t.addColumn("id", (c) =>
        c.uuid().primary().defaultRaw("gen_random_uuid()")
      );
      t.addColumn("name", (c) => c.string());
      t.addColumn("email", (c) => c.string().unique());
      t.addColumn("emailVerified", (c) => c.boolean().default(false));
      t.addColumn("image", (c) => c.string().nullable());
      t.addColumn("createdAt", (c) => c.timestamp());
      t.addColumn("updatedAt", (c) => c.timestamp());
    });

    db.createTable("session", (t) => {
      t.addColumn("id", (c) =>
        c.uuid().primary().defaultRaw("gen_random_uuid()")
      );
      t.addColumn("expiresAt", (c) => c.timestamp());
      t.addColumn("token", (c) => c.string().unique());
      t.addColumn("createdAt", (c) => c.timestamp());
      t.addColumn("updatedAt", (c) => c.timestamp());
      t.addColumn("ipAddress", (c) => c.string().nullable());
      t.addColumn("userAgent", (c) => c.string().nullable());
      t.addColumn("userId", (c) =>
        c.uuid().references("user", "id").cascadeOnDelete()
      );
    });
    db.addIndex("session", ["userId"]);

    db.createTable("account", (t) => {
      t.addColumn("id", (c) =>
        c.uuid().primary().defaultRaw("gen_random_uuid()")
      );
      t.addColumn("accountId", (c) => c.string());
      t.addColumn("providerId", (c) => c.string());
      t.addColumn("userId", (c) =>
        c.uuid().references("user", "id").cascadeOnDelete()
      );
      t.addColumn("accessToken", (c) => c.string().nullable());
      t.addColumn("refreshToken", (c) => c.string().nullable());
      t.addColumn("idToken", (c) => c.string().nullable());
      t.addColumn("accessTokenExpiresAt", (c) => c.timestamp().nullable());
      t.addColumn("refreshTokenExpiresAt", (c) => c.timestamp().nullable());
      t.addColumn("scope", (c) => c.string().nullable());
      t.addColumn("password", (c) => c.string().nullable());
      t.addColumn("createdAt", (c) => c.timestamp());
      t.addColumn("updatedAt", (c) => c.timestamp());
    });
    db.addIndex("account", ["userId"]);

    db.createTable("verification", (t) => {
      t.addColumn("id", (c) =>
        c.uuid().primary().defaultRaw("gen_random_uuid()")
      );
      t.addColumn("identifier", (c) => c.string());
      t.addColumn("value", (c) => c.string());
      t.addColumn("expiresAt", (c) => c.timestamp());
      t.addColumn("createdAt", (c) => c.timestamp());
      t.addColumn("updatedAt", (c) => c.timestamp());
    });
    db.addIndex("verification", ["identifier"]);
  },
  (db) => {
    db.dropTable("verification");
    db.dropTable("account");
    db.dropTable("session");
    db.dropTable("user");
  }
);
