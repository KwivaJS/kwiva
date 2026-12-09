// Unique-job tracker — pending/completion dedupe keys (M6, B1).
//
// `defineJob({ unique })` allows at most one pending record per key;
// duplicates return the existing record id instead of enqueuing. `ttlMs`
// holds the key past completion (duplicates drop until it lapses). The
// tracker is engine-agnostic: liveness comes from `QueueEngine.has(id)`.
// Single-process scope; durable drivers enforce keys atomically later.

/** One tracked key. */
interface UniqueEntry {
  recordId: string;
  /** Set when the record settled (with the job's `ttlMs`); undefined = pending. */
  completedAt?: number;
  ttlMs?: number;
}

const entries = new Map<string, UniqueEntry>();

const identities = new WeakMap<object, string>();
let nextIdentity = 0;

/**
 * Stable in-process identity for a job definition. Unique keys are
 * namespaced by it so two jobs that resolve the same key string never
 * dedupe each other.
 */
export function jobIdentity(job: object): string {
  const existing = identities.get(job);
  if (existing !== undefined) return existing;
  nextIdentity += 1;
  const identity = `job-${String(nextIdentity)}`;
  identities.set(job, identity);
  return identity;
}

/**
 * The live owner of `key`, if any: the pending record id, or the completed
 * id while its ttl hold lasts. Lapsed holds are dropped.
 */
export function uniqueOwner(
  key: string,
  now: number = Date.now()
): string | undefined {
  const entry = entries.get(key);
  if (entry === undefined) return undefined;
  if (
    entry.completedAt !== undefined &&
    (entry.ttlMs === undefined || entry.completedAt + entry.ttlMs <= now)
  ) {
    entries.delete(key);
    return undefined;
  }
  return entry.recordId;
}

/** Claim `key` for a fresh record. */
export function claimUnique(key: string, recordId: string): void {
  entries.set(key, { recordId });
}

/**
 * Release `key` when it is still claimed by `recordId` (rollback drops a
 * deferred dispatch; unrelated claims are left alone).
 */
export function releaseUnique(key: string, recordId: string): void {
  if (entries.get(key)?.recordId === recordId) entries.delete(key);
}

/**
 * Settle `key` (record acked/failed): without ttl the key releases at once;
 * with ttl the completed id stays the owner until the hold lapses.
 */
export function settleUnique(
  key: string,
  recordId: string,
  ttlMs: number | undefined,
  now: number = Date.now()
): void {
  const entry = entries.get(key);
  if (entry !== undefined && entry.recordId !== recordId) return;
  if (ttlMs === undefined) {
    entries.delete(key);
    return;
  }
  entries.set(key, { recordId, completedAt: now, ttlMs });
}

/** Drop every tracked key (tests). */
export function clearUnique(): void {
  entries.clear();
}
