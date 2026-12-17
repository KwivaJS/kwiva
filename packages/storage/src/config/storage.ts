// Storage configuration section (ADR-0018 D4) — plain config, no factory.
//
// The filename is the section key: `src/config/storage.ts` is loaded by
// `defineConfig({ storage: ... })`. Validation fails fast with a KwivaError so
// an unknown driver is a config error, never a missing module at request time.

import { ValidationError } from "@kwivajs/core";

export const STORAGE_DRIVERS = [
  "local",
  "memory",
  "s3",
  "gcs",
  "azure",
  "vercel-blob",
] as const;

export type StorageDriver = (typeof STORAGE_DRIVERS)[number];

export interface DiskConfig {
  /** Adapter name; mapped to a closed registry inside the sealed adapter. */
  driver: StorageDriver;
  /** Filesystem root for the `local` driver (default `./storage/app`). */
  root?: string;
  /** Public base URL; when set, `url()` never signs. */
  publicUrl?: string;
  /** Driver-specific options passed through to the provider adapter. */
  options?: Record<string, unknown>;
}

export interface StorageTenantConfig {
  /** Prefix every key with the ambient tenant id; fail when absent. */
  scoped?: boolean;
  /** Static namespace placed before the tenant id (e.g. `"tenants"`). */
  prefix?: string;
}

export interface StorageConfig {
  /** Name of the disk used by the default-disk methods. */
  default?: string;
  disks?: Record<string, DiskConfig>;
  tenant?: StorageTenantConfig;
}

export interface ResolvedDiskConfig {
  driver: StorageDriver;
  root?: string;
  publicUrl?: string;
  options?: Record<string, unknown>;
}

export interface ResolvedStorageConfig {
  default: string;
  disks: Record<string, ResolvedDiskConfig>;
  tenant?: Required<StorageTenantConfig>;
}

export const DEFAULT_LOCAL_ROOT = "./storage/app";

const DEFAULT_LOCAL_DISK: ResolvedDiskConfig = {
  driver: "local",
  root: DEFAULT_LOCAL_ROOT,
};

function isDriver(value: unknown): value is StorageDriver {
  return (
    typeof value === "string" &&
    (STORAGE_DRIVERS as readonly string[]).includes(value)
  );
}

function resolveDisk(name: string, disk: DiskConfig): ResolvedDiskConfig {
  if (disk === null || typeof disk !== "object") {
    throw new ValidationError(`storage disk "${name}" must be an object`);
  }
  if (!isDriver(disk.driver)) {
    throw new ValidationError(
      `storage disk "${name}" has invalid driver ${JSON.stringify(disk.driver)}; ` +
        `expected one of ${STORAGE_DRIVERS.join(", ")}`,
      { fields: { [`storage.disks.${name}.driver`]: [String(disk.driver)] } }
    );
  }
  const resolved: ResolvedDiskConfig = { driver: disk.driver };
  if (disk.driver === "local") resolved.root = disk.root ?? DEFAULT_LOCAL_ROOT;
  if (disk.publicUrl !== undefined) resolved.publicUrl = disk.publicUrl;
  if (disk.options !== undefined) resolved.options = { ...disk.options };
  return resolved;
}

function resolveTenant(
  tenant: StorageTenantConfig
): Required<StorageTenantConfig> {
  if (tenant.scoped !== undefined && typeof tenant.scoped !== "boolean") {
    throw new ValidationError("storage.tenant.scoped must be a boolean");
  }
  if (tenant.prefix !== undefined && typeof tenant.prefix !== "string") {
    throw new ValidationError("storage.tenant.prefix must be a string");
  }
  return { scoped: tenant.scoped ?? false, prefix: tenant.prefix ?? "" };
}

/** Validate and fill defaults; throws `ValidationError` on bad config. */
export function validateStorageConfig(
  config: StorageConfig = {}
): ResolvedStorageConfig {
  if (config === null || typeof config !== "object") {
    throw new ValidationError("storage config must be an object");
  }
  const disks: Record<string, ResolvedDiskConfig> = {
    local: { ...DEFAULT_LOCAL_DISK },
  };
  for (const [name, disk] of Object.entries(config.disks ?? {})) {
    disks[name] = resolveDisk(name, disk);
  }
  const defaultDisk = config.default ?? "local";
  if (typeof defaultDisk !== "string" || disks[defaultDisk] === undefined) {
    throw new ValidationError(
      `storage.default "${String(defaultDisk)}" does not name a configured disk`,
      { fields: { "storage.default": [String(defaultDisk)] } }
    );
  }
  const resolved: ResolvedStorageConfig = { default: defaultDisk, disks };
  if (config.tenant !== undefined)
    resolved.tenant = resolveTenant(config.tenant);
  return resolved;
}
