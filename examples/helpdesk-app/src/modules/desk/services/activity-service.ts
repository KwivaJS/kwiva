import { defineService } from "@kwivajs/core";

import type { ActivityView } from "#/app/contracts";
import { Activity } from "#/modules/desk/models/activity";
import { inTenant } from "./scope";

interface ActivityRow {
  id: string;
  workspaceId: string;
  actorId: string;
  action: string;
  subjectType: string;
  subjectId: string;
  createdAt: unknown;
}

const toView = (row: ActivityRow): ActivityView => ({
  id: row.id,
  workspaceId: row.workspaceId,
  actorId: row.actorId,
  action: row.action,
  subjectType: row.subjectType,
  subjectId: row.subjectId,
  createdAt:
    row.createdAt instanceof Date
      ? row.createdAt.toISOString()
      : String(row.createdAt),
});

/** Append-only activity feed; every entry is tenant-scoped by workspace id. */
export const ActivityService = defineService<{
  record(input: {
    workspaceId: string;
    actorId: string;
    action: string;
    subjectType: string;
    subjectId: string;
    meta?: Record<string, unknown>;
  }): Promise<ActivityView>;
  list(workspaceId: string, limit?: number): Promise<ActivityView[]>;
}>(() => ({
  async record(input): Promise<ActivityView> {
    return inTenant(input.workspaceId, async () => {
      const row = await Activity.create({
        workspaceId: input.workspaceId,
        actorId: input.actorId,
        action: input.action,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        meta: input.meta ?? {},
        createdBy: input.actorId,
        updatedBy: input.actorId,
      });
      return toView(row as unknown as ActivityRow);
    });
  },

  async list(workspaceId: string, limit = 50): Promise<ActivityView[]> {
    return inTenant(workspaceId, async () => {
      const rows = await Activity.where("workspace_id", workspaceId)
        .orderBy("created_at", "desc")
        .limit(limit)
        .get();
      return rows.map((row) => toView(row as unknown as ActivityRow));
    });
  },
}));
