import { defineService, getKv, KwivaError, NotFoundError } from "@kwivajs/core";
import { emit } from "@kwivajs/events";
import { defineConversions } from "@kwivajs/image";
import { getStorage, type DiskLike } from "@kwivajs/storage";

import type { AttachmentView } from "#/app/contracts";
import { AttachmentAddedEvent } from "#/modules/desk/events/attachment-added";
import { Attachment } from "#/modules/desk/models/attachment";
import { Ticket } from "#/modules/desk/models/ticket";
import { inTenant } from "./scope";

interface AttachmentRow {
  id: string;
  ticketId: string;
  workspaceId: string | null;
  key: string;
  name: string;
  mime: string;
  size: number;
  createdAt: unknown;
}

const toView = (row: AttachmentRow): AttachmentView => ({
  id: row.id,
  ticketId: row.ticketId,
  key: row.key,
  name: row.name,
  mime: row.mime,
  size: row.size,
  createdAt:
    row.createdAt instanceof Date
      ? row.createdAt.toISOString()
      : String(row.createdAt),
});

/** Basename only: no separators, no traversal, bounded length. */
const safeName = (name: string): string =>
  name
    .split(/[\\/]/)
    .pop()
    ?.replace(/[^A-Za-z0-9._-]/g, "_")
    .slice(-120) || "attachment";

const hex = (buffer: ArrayBuffer): string =>
  Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");

/** Content digest: same bytes dedupe, different bytes never do. */
async function fingerprint(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.slice().buffer);
  return hex(digest);
}

const kv = () => getKv().namespace("helpdesk-attachments");

/** Raster previews stored next to the original under `<key>.thumb.webp`. */
const conversions = defineConversions({
  thumbnail: {
    width: 128,
    height: 128,
    fit: "cover",
    format: "webp",
    quality: 80,
  },
});

const THUMBNAIL_SUFFIX = ".thumb.webp";
const isImage = (mime: string): boolean => mime.startsWith("image/");

/** Signed when the disk supports it; local disks fall back to a plain URL. */
async function urlOf(disk: DiskLike, key: string): Promise<string> {
  const capabilities = await disk.capabilities();
  return capabilities.signedUrl.supported
    ? disk.signedUrl(key, { expiresIn: 600 })
    : disk.url(key);
}

/**
 * AttachmentService — bytes live on the `attachments` disk under the disk's
 * own tenant qualification; the row stores the relative key plus metadata.
 * Signed URLs are authorized by row id, never by a caller-supplied key.
 */
export const AttachmentService = defineService<{
  upload(input: {
    ticketId: string;
    workspaceId: string;
    name: string;
    bytes: Uint8Array;
    mime: string;
    actorId: string;
  }): Promise<AttachmentView>;
  signedUrl(workspaceId: string, id: string): Promise<string>;
  list(workspaceId: string, ticketId: string): Promise<AttachmentView[]>;
  remove(workspaceId: string, id: string): Promise<void>;
}>(() => ({
  async upload(input): Promise<AttachmentView> {
    if (input.bytes.byteLength === 0) {
      throw new KwivaError("VALIDATION", "attachment must not be empty", {
        fields: { data: ["empty"] },
      });
    }
    return inTenant(input.workspaceId, async () => {
      const ticket = await Ticket.where("workspace_id", input.workspaceId)
        .where("id", input.ticketId)
        .first();
      if (ticket === null) {
        throw new NotFoundError(`ticket "${input.ticketId}" not found`);
      }
      const digest = await fingerprint(input.bytes);
      const guardKey = `${input.workspaceId}:${input.ticketId}:${digest}`;
      const previousId = await kv().get(guardKey);
      if (typeof previousId === "string") {
        const existing = await Attachment.find(previousId);
        if (existing !== null) {
          return toView(existing as unknown as AttachmentRow);
        }
      }
      const key = `${input.ticketId}/${crypto.randomUUID()}-${safeName(input.name)}`;
      const disk = getStorage().disk("attachments");
      await disk.put(key, input.bytes, { contentType: input.mime });
      try {
        if (isImage(input.mime)) {
          await conversions.store(
            input.bytes,
            "thumbnail",
            disk,
            `${key}${THUMBNAIL_SUFFIX}`
          );
        }
        const row = await Attachment.create({
          ticketId: input.ticketId,
          workspaceId: input.workspaceId,
          uploaderId: input.actorId,
          key,
          name: input.name,
          mime: input.mime,
          size: input.bytes.byteLength,
        });
        const view = toView(row as unknown as AttachmentRow);
        await kv().set(guardKey, view.id, { ttl: 300_000 });
        await emit(AttachmentAddedEvent, {
          id: view.id,
          ticketId: view.ticketId,
          workspaceId: input.workspaceId,
          key: view.key,
          name: view.name,
          mime: view.mime,
          size: view.size,
          actorId: input.actorId,
          createdAt: view.createdAt,
        });
        return view;
      } catch (error) {
        // Compensate the object writes when metadata persistence fails.
        await disk.delete(`${key}${THUMBNAIL_SUFFIX}`).catch(() => undefined);
        await disk.delete(key).catch(() => undefined);
        throw error;
      }
    });
  },

  async signedUrl(workspaceId: string, id: string): Promise<string> {
    return inTenant(workspaceId, async () => {
      const row = await Attachment.where("workspace_id", workspaceId)
        .where("id", id)
        .first();
      if (row === null) {
        throw new NotFoundError(`attachment "${id}" not found`);
      }
      const stored = row as unknown as AttachmentRow;
      return urlOf(getStorage().disk("attachments"), stored.key);
    });
  },

  async list(workspaceId: string, ticketId: string): Promise<AttachmentView[]> {
    return inTenant(workspaceId, async () => {
      const rows = await Attachment.where("workspace_id", workspaceId)
        .where("ticket_id", ticketId)
        .orderBy("created_at", "asc")
        .get();
      return rows.map((row) => toView(row as unknown as AttachmentRow));
    });
  },

  async remove(workspaceId: string, id: string): Promise<void> {
    await inTenant(workspaceId, async () => {
      const row = await Attachment.where("workspace_id", workspaceId)
        .where("id", id)
        .first();
      if (row === null) return;
      const stored = row as unknown as AttachmentRow;
      await getStorage().disk("attachments").delete(`${stored.key}${THUMBNAIL_SUFFIX}`);
      await getStorage().disk("attachments").delete(stored.key);
      await row.forceDelete();
    });
  },
}));
