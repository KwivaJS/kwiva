import { defineMigration } from "@kwivajs/data";

/** Attachment display name (original filename), defaulted for old rows. */
export const addAttachmentName = defineMigration(
  "0004_add_attachment_name",
  (db) => {
    db.addColumn("attachments", (t) => {
      t.addColumn("name", (c) => c.string().default("attachment"));
    });
  },
  (db) => {
    db.dropColumn("attachments", "name");
  }
);
