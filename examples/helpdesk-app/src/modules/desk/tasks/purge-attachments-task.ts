import { runWithTenant } from "@kwivajs/core";
import { getDb } from "@kwivajs/data";
import { defineTask } from "@kwivajs/jobs";
import { getStorage } from "@kwivajs/storage";

import { Attachment } from "#/modules/desk/models/attachment";

const BATCH = 100;

interface PurgeResult {
  readonly purged: number;
  readonly failed: number;
}

async function purgeSoftDeleted(): Promise<PurgeResult> {
  const rows = await getDb()
    .selectFrom("attachments")
    .select(["id", "key", "workspace_id"])
    .where("deleted_at", "is not", null)
    .limit(BATCH)
    .execute();
  const disk = getStorage().disk("attachments");
  let purged = 0;
  let failed = 0;
  for (const row of rows) {
    const key = row["key"];
    const id = row["id"];
    const workspaceId = row["workspace_id"];
    if (
      typeof key !== "string" ||
      typeof id !== "string" ||
      typeof workspaceId !== "string" ||
      workspaceId === ""
    ) {
      failed += 1;
      continue;
    }
    try {
      await runWithTenant({ tenantId: workspaceId }, async () => {
        if (await disk.exists(key)) await disk.delete(key);
      });
      // Hard-delete metadata only after the object is gone.
      await Attachment.where("id", id).forceDelete();
      purged += 1;
    } catch {
      failed += 1;
    }
  }
  return { purged, failed };
}

// PurgeAttachmentsTask — nightly cron (03:30) that removes bytes from the
// attachment disk after soft deletion, then hard-deletes the metadata rows.
// Each row re-enters its own tenant because the disk is tenant-scoped.
export const PurgeAttachmentsTask = defineTask({
  schedule: "30 3 * * *",
  description: "Purge files for soft-deleted attachments",
  preventOverlapping: true,
  handler: async (ctx) => {
    const result = await purgeSoftDeleted();
    ctx.logger.info("purged attachment files", {
      purged: result.purged,
      failed: result.failed,
    });
    return result;
  },
});
