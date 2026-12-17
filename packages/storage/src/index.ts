// @kwivajs/storage — disks API over the sealed files-sdk engine (ADR-0018).
// Engine rule: `files-sdk` is imported only by `src/storage/files-adapter.ts`.
export * from "./assets";
export * from "./config";
export * from "./storage";
// Value-object storage API (explicit for discoverability; also re-exported
// through the storage domain barrel above).
export {
  createStorage,
  RecordingDisk,
  assertSafeKey,
  scopeKey,
} from "./storage";
export type {
  CreateStorageOptions,
  DiskLike,
  DiskOptions,
  RecordingView,
  ScopedStorage,
  StorageValue,
} from "./storage";
