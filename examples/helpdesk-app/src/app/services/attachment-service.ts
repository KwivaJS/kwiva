import { defineService, getCache, getKv } from "@kwiva/core";
import { createStorage, scopeKey, type StorageConfig } from "@kwiva/storage";

import type { AttachmentView } from "../contracts";
import { Attachment } from "../models/attachment";
import { inTenant, tenantIdOf } from "./scope";

interface AttachmentRow {
  id: string;
  ticketId: string;
  key: string;
  mime: string;
  size: number;
  createdAt: unknown;
}

const toView = (row: AttachmentRow): AttachmentView => ({
  id: row.id,
  ticketId: row.ticketId,
  key: row.key,
  mime: row.mime,
  size: row.size,
  createdAt: String(row.createdAt),
});

const safeName = (name: string): string =>
  name.replace(/[^A-Za-z0-9._-]/g, "_").slice(-120) || "attachment";

const workspaceOfKey = (key: string): string => {
  const [workspaceId] = key.split("/");
  return workspaceId ?? "";
};

async function fingerprint(input: {
  ticketId: string;
  workspaceId: string;
  name: string;
  bytes: Uint8Array;
  mime: string;
}): Promise<string> {
  const source = `${input.workspaceId}:${input.ticketId}:${input.name}:${input.mime}:${input.bytes.byteLength}`;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(source)
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

/**
 * AttachmentService — tenant-prefixed storage keys plus a KV idempotency
 * guard and a small cache of wire views. The storage value is built once from
 * the app's `storage` config section at boot.
 */
export const AttachmentService = defineService<{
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
}>(({ context }) => {
  const config = (context.config["storage"] ?? {}) as StorageConfig;
  const storage = createStorage(config);

  const kv = () => getKv().namespace("helpdesk-attachments");

  async function byId(id: string): Promise<AttachmentRow | null> {
    const row = await Attachment.find(id);
    return row === null ? null : (row as unknown as AttachmentRow);
  }

  return {
    async upload(input): Promise<AttachmentView> {
      return inTenant(input.workspaceId, async () => {
        const idempotencyKey = await fingerprint(input);
        const previousId = await kv().get(idempotencyKey);
        if (typeof previousId === "string") {
          const existing = await byId(previousId);
          if (existing !== null) return toView(existing);
        }
        const key = scopeKey(
          input.workspaceId,
          `${input.ticketId}/${safeName(input.name)}`
        );
        await storage.withTenant(input.workspaceId).put(key, input.bytes, {
          contentType: input.mime,
        });
        const row = await Attachment.create({
          ticketId: input.ticketId,
          workspaceId: input.workspaceId,
          key,
          mime: input.mime,
          size: input.bytes.byteLength,
        });
        const view = toView(row as unknown as AttachmentRow);
        await kv().set(idempotencyKey, view.id, { ttl: 300_000 });
        await getCache().set(`attachment:${view.id}`, view, {
          tags: [`attachments:${input.workspaceId}`],
        });
        return view;
      });
    },

    async signedUrl(key: string): Promise<string> {
      const workspaceId = workspaceOfKey(key);
      if (workspaceId === "") {
        throw new Error("attachment key does not contain a workspace scope");
      }
      return inTenant(workspaceId, () =>
        storage.withTenant(workspaceId).signedUrl(key, { expiresIn: 600 })
      );
    },

    async list(ticketId: string): Promise<AttachmentView[]> {
      const tenantId = tenantIdOf();
      let query = Attachment.where("ticket_id", ticketId);
      if (tenantId !== undefined) query = query.where("workspace_id", tenantId);
      const rows = await query.orderBy("created_at", "asc").get();
      return rows.map((row) => toView(row as unknown as AttachmentRow));
    },

    async remove(id: string): Promise<void> {
      const row = await byId(id);
      if (row === null) return;
      const workspaceId = workspaceOfKey(row.key);
      await inTenant(workspaceId, async () => {
        await storage.withTenant(workspaceId).delete(row.key);
        await getCache().delete(`attachment:${row.id}`);
        await Attachment.where("id", id).delete();
      });
    },
  };
});
