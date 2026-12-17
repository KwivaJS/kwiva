// Retention pruning for Panel-owned rows (notifications, exports, imports,
// revisions, action requests). Runs from the queued prune job and uses the
// same stores as the request path. Audit rows are pruned by @kwivajs/audit's
// own job against its retention config (ADR-0142) — never here.

import type { PanelModelKey } from "./internal-units";
import { getPanelPersistence } from "./runtime";

const PRUNABLE: readonly PanelModelKey[] = [
  "notifications",
  "exports",
  "imports",
  "revisions",
  "actionRequests",
];

const DAY_MS = 24 * 60 * 60 * 1000;

function stampOf(row: Record<string, unknown>): number | undefined {
  const raw = row["createdAt"] ?? row["at"];
  if (raw === undefined) return undefined;
  const stamp = new Date(String(raw)).getTime();
  return Number.isNaN(stamp) ? undefined : stamp;
}

/** Delete rows older than the configured retention window. */
export async function prunePanelData(now: Date = new Date()): Promise<number> {
  const persistence = getPanelPersistence();
  if (persistence === undefined) return 0;
  const retention = persistence.config.retention;
  const days: Partial<Record<PanelModelKey, number>> = {
    notifications: retention.notificationDays,
    exports: retention.exportDays,
    imports: retention.importDays,
    revisions: retention.revisionDays,
    actionRequests: retention.actionDays,
  };
  let removed = 0;
  for (const name of PRUNABLE) {
    const cutoff =
      now.getTime() - (days[name] ?? retention.notificationDays) * DAY_MS;
    const collection = persistence.stores.collection(name);
    for (const row of await collection.list({ limit: 1000 })) {
      const stamp = stampOf(row);
      if (stamp === undefined || stamp >= cutoff) continue;
      removed += await collection.remove(String(row["id"]));
    }
  }
  return removed;
}
