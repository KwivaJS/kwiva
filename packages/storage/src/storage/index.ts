// @kwiva/storage — storage domain: disks, facade, fake, and Kwiva contracts
// (ADR-0018). The sealed engine adapter is intentionally NOT re-exported.
export { Disk } from "./disk";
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
export { StorageError, isStorageError, storageCodeOf } from "./errors";
export type { StorageErrorCode } from "./errors";
export type {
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
