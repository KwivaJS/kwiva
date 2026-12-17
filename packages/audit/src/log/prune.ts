// Retention pruning (ADR-0142). Deleting old events shortens the hash chain,
// so prune returns one anchor per tenant (the newest pruned hash) that
// verification can start from. Callers that need durable evidence persist the
// anchors with the export before the rows disappear.

import type { AuditRowStore } from "../store";
import { stampOf } from "../store";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface PruneAuditOptions {
  /** Clock override (tests). */
  readonly now?: Date;
  /** Days to keep; 0 (or less) disables pruning. Defaults to config. */
  readonly retentionDays?: number;
  /** Rows examined per batch. */
  readonly batchSize?: number;
}

export interface PruneAuditResult {
  readonly removed: number;
  /** tenantId ("" = global chain) → hash of its newest pruned event. */
  readonly anchors: Readonly<Record<string, string>>;
}

/** Delete events older than the retention window, in ascending time order. */
export async function pruneAuditEvents(
  store: AuditRowStore,
  options: PruneAuditOptions = {}
): Promise<PruneAuditResult> {
  const now = options.now ?? new Date();
  const days = options.retentionDays ?? 365;
  if (days <= 0) return { removed: 0, anchors: {} };
  const cutoff = now.getTime() - days * DAY_MS;
  const batchSize = options.batchSize ?? 500;
  const anchors: Record<string, string> = {};
  let removed = 0;
  for (;;) {
    const rows = await store.list({
      orderBy: "at",
      direction: "asc",
      limit: batchSize,
    });
    const expired = rows.filter((row) => {
      const stamp = stampOf(row);
      return stamp !== undefined && stamp < cutoff;
    });
    if (expired.length === 0) break;
    for (const row of expired) {
      const tenant = typeof row["tenantId"] === "string" ? row["tenantId"] : "";
      const hash = row["hash"];
      if (typeof hash === "string") anchors[tenant] = hash;
      removed += await store.remove(String(row["id"]));
    }
    if (rows.length < batchSize) break;
  }
  return { removed, anchors };
}
