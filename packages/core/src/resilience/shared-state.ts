// Cache-backed breaker state (ADR-0146): best-effort coordination over a
// StoreDriver's atomic add/compareAndSet primitives (ADR-0019).
//
// This is coordination, not a distributed guarantee: two processes can both
// observe a stale record under contention, and an exhausted CAS retry gives
// up rather than pretend a write landed. A driver without the atomics is
// rejected with CAPABILITY at construction.

import { currentTenant, tenantKeyToken } from "../context/tenant-als";
import { KwivaError } from "../errors";
import type { StoreDriver } from "../store/store-contract";
import {
  decodeBreakerRecord,
  encodeBreakerRecord,
  initialBreakerRecord,
  type BreakerRecord,
} from "./state";

const MAX_CAS_ATTEMPTS = 8;

/** Shared breaker state bound to one tenant-qualified driver key. */
export interface SharedBreakerStore {
  /** Tenant-qualified key holding the encoded record. */
  readonly key: string;
  /** Latest record; a fresh closed record on miss or corrupt payload. */
  read(): Promise<BreakerRecord>;
  /** Compare-and-set one transition; returns the last observed record. */
  mutate(
    change: (record: BreakerRecord) => BreakerRecord
  ): Promise<BreakerRecord>;
  /** Unconditional write (explicit reset). */
  write(record: BreakerRecord): Promise<void>;
}

interface Atomics {
  add: (key: string, value: string) => Promise<boolean>;
  compareAndSet: (
    key: string,
    expected: string,
    value: string
  ) => Promise<boolean>;
}

function requireAtomics(driver: StoreDriver, name: string): Atomics {
  const add = driver.add?.bind(driver);
  const compareAndSet = driver.compareAndSet?.bind(driver);
  const missing: string[] = [];
  if (add === undefined) missing.push("add()");
  if (compareAndSet === undefined) missing.push("compareAndSet()");
  if (add === undefined || compareAndSet === undefined) {
    throw new KwivaError(
      "CAPABILITY",
      `circuit breaker "${name}" cannot share state: the StoreDriver has no ${missing.join(" or ")}`,
      { fields: { name, missing } }
    );
  }
  return { add, compareAndSet };
}

function breakerKey(name: string): string {
  const parts = ["kwiva", "resilience", "breaker"];
  const tenant = currentTenant();
  if (tenant !== undefined) parts.push(tenantKeyToken(tenant.tenantId));
  parts.push(name);
  return parts.join(":");
}

async function readRecord(
  driver: StoreDriver,
  key: string
): Promise<BreakerRecord> {
  const entry = await driver.get(key);
  if (entry === undefined) return initialBreakerRecord();
  return decodeBreakerRecord(entry.value) ?? initialBreakerRecord();
}

async function mutateRecord(
  driver: StoreDriver,
  key: string,
  atomics: Atomics,
  change: (record: BreakerRecord) => BreakerRecord
): Promise<BreakerRecord> {
  let current = initialBreakerRecord();
  for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
    const entry = await driver.get(key);
    current =
      entry === undefined
        ? initialBreakerRecord()
        : (decodeBreakerRecord(entry.value) ?? initialBreakerRecord());
    const next = change(current);
    const encoded = encodeBreakerRecord(next);
    if (encoded === encodeBreakerRecord(current)) return next;
    const written =
      entry === undefined
        ? await atomics.add(key, encoded)
        : await atomics.compareAndSet(key, entry.value as string, encoded);
    if (written) return next;
  }
  return current;
}

/**
 * Bind shared breaker state for `name` to `driver`.
 * @throws KwivaError("CAPABILITY") when the driver lacks add/compareAndSet.
 */
export function createSharedBreakerStore(
  driver: StoreDriver,
  name: string
): SharedBreakerStore {
  const atomics = requireAtomics(driver, name);
  const key = breakerKey(name);
  return {
    key,
    read: () => readRecord(driver, key),
    mutate: (change) => mutateRecord(driver, key, atomics, change),
    write: async (record) => {
      await driver.set(key, encodeBreakerRecord(record));
    },
  };
}
