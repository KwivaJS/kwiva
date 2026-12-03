import { defineConfig, env } from "@kwiva/core";

// `storage` — owned by @kwiva/storage (StorageConfig). Driver names select
// sealed adapters; remote-driver credentials belong in the environment (no
// literal secrets here). STORAGE_* overrides apply on top.
const E = env();

export default defineConfig({
  /** Disk used by the default-disk methods. */
  default: E.STORAGE_DEFAULT || "attachments",
  disks: {
    attachments: {
      /** local | memory | s3 | gcs | azure | vercel-blob. */
      driver: E.STORAGE_DISKS_ATTACHMENTS_DRIVER || "local",
      /** Filesystem root for local storage. */
      root: E.STORAGE_DISKS_ATTACHMENTS_ROOT || "./storage/attachments",
      /** Public base URL; when set, url() never signs. */
      publicUrl: E.STORAGE_DISKS_ATTACHMENTS_PUBLIC_URL || undefined,
      /** Driver-specific options passed through to the adapter. */
      options: {},
    },
    exports: {
      driver: E.STORAGE_DISKS_EXPORTS_DRIVER || "local",
      root: E.STORAGE_DISKS_EXPORTS_ROOT || "./storage/exports",
      publicUrl: E.STORAGE_DISKS_EXPORTS_PUBLIC_URL || undefined,
      options: {},
    },
  },
  tenant: {
    /** Prefix every key with the ambient tenant id; fail when absent. */
    scoped: E.STORAGE_TENANT_SCOPED !== "false",
    /** Static namespace placed before the tenant id. */
    prefix: E.STORAGE_TENANT_PREFIX || "helpdesk",
  },
});
