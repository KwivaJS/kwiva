// @kwivajs/storage — storage domain: disks, facade, fake, and Kwiva contracts
// (ADR-0018). The sealed engine adapter is intentionally NOT re-exported.
export { Disk, type DiskOptions } from "./disk";
export {
  Storage,
  initStorage,
  getStorage,
  resetStorage,
  storage,
} from "./storage";
export {
  FakeDisk,
  assertDeleted,
  assertExists,
  assertMissing,
  assertUploaded,
} from "./fake";
export type { FakeStorage, UploadAssertionOptions } from "./fake";
export { RecordingDisk, type RecordingView } from "./recording";
export { assertSafeKey, scopeKey } from "./scope";
export {
  createStorage,
  type CreateStorageOptions,
  type ScopedStorage,
  type StorageValue,
} from "./value";
export { StorageError, isStorageError, storageCodeOf } from "./errors";
export type { StorageErrorCode } from "./errors";
export type {
  DiskLike,
  FileMeta,
  KwivaFileHandle,
  ListPage,
  ListParams,
  PutOptions,
  SearchParams,
  SignedUpload,
  SignedUploadOptions,
  SignedUrlOptions,
  StorageAdapter,
  StorageBody,
  StorageCall,
  StorageCapabilities,
  StorageUrlOptions,
  StoredFile,
  UploadResult,
} from "./contracts";
