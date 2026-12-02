import { defineConfig } from "@kwiva/core";

// `storage` — owned by @kwiva/storage (StorageConfig). Plain section;
// driver names select sealed adapters, never imported by app code. Blob data
// lives under the configured roots; credentials for remote drivers belong in
// the environment (no literal secrets here). STORAGE_* overrides apply.
export default defineConfig({
  /** Disk used by the default-disk methods. */
  default: "attachments",
  disks: {
    attachments: {
      /** local | memory | s3 | gcs | azure | vercel-blob. */
      driver: "local",
      /** Filesystem root for local storage. */
      root: "./storage/attachments",
      /** Public base URL; when set, url() never signs. */
      publicUrl: undefined,
      /** Driver-specific options passed through to the adapter. */
      options: {},
    },
    exports: {
      driver: "local",
      root: "./storage/exports",
      publicUrl: undefined,
      options: {},
    },
  },
  tenant: {
    /** Prefix every key with the ambient tenant id; fail when absent. */
    scoped: true,
    /** Static namespace placed before the tenant id. */
    prefix: "helpdesk",
  },
});
