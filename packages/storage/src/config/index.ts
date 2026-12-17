// @kwivajs/storage — config domain: disks section + validation (ADR-0018).
export { validateStorageConfig, STORAGE_DRIVERS } from "./storage";
export type {
  DiskConfig,
  ResolvedDiskConfig,
  ResolvedStorageConfig,
  StorageConfig,
  StorageDriver,
  StorageTenantConfig,
} from "./storage";
export { DEFAULT_LOCAL_ROOT } from "./storage";
