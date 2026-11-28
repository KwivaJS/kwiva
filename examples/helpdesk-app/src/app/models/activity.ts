import { defineModel, registerModel } from "@kwiva/data";

/**
 * Tenant audit feed. `audit: true` declares the createdBy/updatedBy columns;
 * they are declared optional here so event/job writers need not supply an
 * acting user. `meta` carries the JSON snapshot of the change.
 */
export const Activity = defineModel(
  (f) => ({
    id: f.id(),
    workspaceId: f.uuid(),
    actorId: f.uuid(),
    action: f.string(),
    subjectType: f.string(),
    subjectId: f.string(),
    meta: f.json<Record<string, unknown>>().default({}),
    createdBy: f.uuid().optional(),
    updatedBy: f.uuid().optional(),
    workspace: f.belongsTo("Workspace"),
    actor: f.belongsTo("User"),
  }),
  {
    timestamps: true,
    audit: true,
    tenantField: "workspaceId",
    permission: "activities",
    casts: { meta: "json" },
    scopes: {
      inWorkspace: (q, workspaceId: string) =>
        q.where((f) => f.workspaceId, workspaceId),
      forSubject: (q, subjectType: string, subjectId: string) =>
        q
          .where((f) => f.subjectType, subjectType)
          .where((f) => f.subjectId, subjectId),
    },
  }
);

registerModel("Activity", Activity as never);
