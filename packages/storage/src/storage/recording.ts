// Explicit recording decorator for storage disks (ADR-0018 D6).
// Call recording is opt-in: production value-object disks never grow a log,
// while tests can wrap a disk with this decorator and assert against it.

import type {
  ResolvedDiskConfig,
  StorageTenantConfig,
} from "../config/storage";
import type { StorageCall, StorageAdapter } from "./contracts";
import { Disk } from "./disk";
import {
  assertDeleted,
  assertExists,
  assertMissing,
  assertUploaded,
  type UploadAssertionOptions,
} from "./assertions";

/** A disk that records calls and exposes assertion helpers. */
export class RecordingDisk extends Disk {
  constructor(
    name: string,
    config: ResolvedDiskConfig,
    tenant?: Required<StorageTenantConfig>,
    adapter?: StorageAdapter | Promise<StorageAdapter>
  ) {
    super(name, config, tenant, adapter, { record: true });
  }

  assertUploaded(key: string, opts?: UploadAssertionOptions): Promise<void> {
    return assertUploaded(this, key, opts);
  }

  assertExists(key: string): Promise<void> {
    return assertExists(this, key);
  }

  assertMissing(key: string): Promise<void> {
    return assertMissing(this, key);
  }

  assertDeleted(key: string): Promise<void> {
    return assertDeleted(this, key);
  }
}

/** Recording-enabled view returned by `createStorage(...).recording()`. */
export interface RecordingView {
  readonly disk: RecordingDisk;
  readonly calls: readonly StorageCall[];
  assertUploaded(key: string, opts?: UploadAssertionOptions): Promise<void>;
  assertExists(key: string): Promise<void>;
  assertMissing(key: string): Promise<void>;
  assertDeleted(key: string): Promise<void>;
  reset(): void;
  restore(): void;
}

/** Adapt a recording disk into the view used by `fake()` and `recording()`. */
export function createRecordingView(disk: RecordingDisk): RecordingView {
  return {
    disk,
    get calls() {
      return disk.calls();
    },
    assertUploaded: (key, opts) => assertUploaded(disk, key, opts),
    assertExists: (key) => assertExists(disk, key),
    assertMissing: (key) => assertMissing(disk, key),
    assertDeleted: (key) => assertDeleted(disk, key),
    reset: () => disk.clearCalls(),
    restore: () => undefined,
  };
}
