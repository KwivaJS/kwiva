# @kwivajs/storage

Object storage for Kwiva: one disk API over local, memory, S3, GCS, Azure and
Vercel Blob, with tenant scoping, signed URLs and a fake for tests.

The Files SDK is sealed inside this package. Application code imports
`@kwivajs/storage` and never a cloud SDK.

## Install

```bash
bun add @kwivajs/storage
```

Cloud drivers are optional peer dependencies — install only the SDK for the
disk you use:

```bash
bun add @aws-sdk/client-s3 @aws-sdk/s3-request-presigner @aws-sdk/s3-presigned-post
bun add @google-cloud/storage
bun add @azure/storage-blob
bun add @vercel/blob
```

## What it owns

- The `storage` singleton and `initStorage` / `getStorage` / `resetStorage`.
- `storage.disk(name)` with `put`, `get`, `download`, `head`, `exists`,
  `delete`, `list`, `listAll`, `search`, `copy`, `move`, `url`, `signedUrl`,
  `signedUploadUrl` and `file(key)`.
- Tenant scoping: keys are prefixed `{prefix}/{tenantId}/…` and fail closed
  when a tenant is required but missing.
- Typed errors: `StorageError` with `STORAGE_NOT_FOUND`, `STORAGE_CONFLICT`,
  `STORAGE_INVALID`, `STORAGE_UNAVAILABLE`, `STORAGE_TENANT_REQUIRED`.
- Test doubles: `storage.fake()`, `FakeDisk`, `MemoryDisk`, `RecordingDisk`.
- Build asset URLs: `assetUrl(key)` reads the hashed asset manifest.
- `StorageConfig` / `validateStorageConfig` for `src/config/storage.ts`.

## Usage

### Configure

```ts
// src/config/storage.ts
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig({
  default: "uploads",
  disks: {
    uploads: { driver: "local", root: "./storage/uploads" },
    avatars: { driver: "s3", options: { bucket: "avatars" } },
  },
  tenant: { scoped: true, prefix: "app" },
});
```

Drivers: `local`, `memory`, `s3`, `gcs`, `azure`, `vercel-blob`. Credentials
come from env or the cloud secret store — config never holds literals.

### Read and write

```ts
import { assetUrl, storage } from "@kwivajs/storage";

const result = await storage.disk("uploads").put("invoices/1.pdf", body);
const file = await storage.disk("uploads").get("invoices/1.pdf");
const meta = await storage.disk("uploads").head("invoices/1.pdf");
const url = await storage
  .disk("uploads")
  .signedUrl("invoices/1.pdf", { expiresIn: 3600 });

await storage.disk("uploads").move("invoices/1.pdf", "archive/1.pdf");
await storage.disk("uploads").delete("archive/1.pdf");

const src = assetUrl("logo.svg"); // hashed build asset
```

The facade proxies the same methods on the default disk, so
`storage.put(...)` works when only one disk is configured.

### Uploads

```ts
const upload = await storage
  .disk("avatars")
  .signedUploadUrl("users/1.png", { expiresIn: 600, maxSize: 2_000_000 });
// hand `upload.url` and `upload.fields` to the browser
```

### Tests

```ts
import { initStorage, storage } from "@kwivajs/storage";

initStorage({ disks: { uploads: { driver: "memory" } } });
storage.fake(); // recording disk: assertUploaded / assertMissing / …
```

## Main exports

`storage`, `initStorage`, `getStorage`, `resetStorage`, `Storage`,
`StorageError`, `isStorageError`, `storageCodeOf`, `assetUrl`, `Disk`,
`ScopedDisk`, `FakeDisk`, `MemoryDisk`, `RecordingDisk`,
`createFilesAdapter`, `createMemoryAdapter`, `createRecordingView`,
`assertUploaded`, `assertExists`, `assertMissing`, `assertDeleted`,
`assertWithinScope`, `validateStorageConfig`, `STORAGE_DRIVERS`,
`DEFAULT_LOCAL_ROOT`, and the exported value types.

## Documentation

- <https://kwiva.js.org>
- [Storage facades and drivers](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/07-feature-catalog.md#storage-cache-and-kv-plain-facades)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivastorage--disks)
