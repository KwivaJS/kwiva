// `storage.fake()` — in-memory disk plus call recording and assertions
// (ADR-0018 D6). No bucket, no peer dependency, no network.
//
// The fake is the recording decorator backed by the memory adapter; all its
// assertions are shared with `createStorage(...).recording()`.

import type { StorageCall } from "./contracts";
import { createMemoryAdapter } from "./files-adapter";
import { RecordingDisk } from "./recording";

export {
  assertDeleted,
  assertExists,
  assertMissing,
  assertUploaded,
} from "./assertions";
export type { UploadAssertionOptions } from "./assertions";

/** A disk backed by the in-memory adapter, with recording enabled. */
export class FakeDisk extends RecordingDisk {
  constructor() {
    super("fake", { driver: "memory" }, undefined, () => createMemoryAdapter());
  }
}

/** Handle returned by `storage.fake()`. */
export interface FakeStorage {
  readonly disk: FakeDisk;
  readonly calls: readonly StorageCall[];
  reset(): void;
  restore(): void;
}
