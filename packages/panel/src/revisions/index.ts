// Record revision helpers. Persistence is the `panel_revisions` internal model.

export interface Revision<T = unknown> {
  readonly id: string;
  readonly resource: string;
  readonly resourceId: string;
  readonly author: string;
  readonly snapshot: T;
  readonly createdAt: Date;
}

/** Top-level keys whose values differ between two snapshots. */
export function changedKeys(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys]
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .sort();
}

/** Restore is an explicit, authorized write; this only returns the payload. */
export function restorePayload<T>(revision: Revision<T>): T {
  return revision.snapshot;
}

export function revisionSummary(
  revision: Revision<Record<string, unknown>>,
  current: Record<string, unknown>
): string {
  const keys = changedKeys(current, revision.snapshot);
  return keys.length === 0 ? "No changes" : `Changed: ${keys.join(", ")}`;
}
