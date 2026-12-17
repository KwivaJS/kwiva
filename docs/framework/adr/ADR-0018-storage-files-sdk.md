---
title: ADR-0018 — Storage: files-sdk engine, sealed, disks API
status: Accepted
date: 2026-11-06
scope: @kwivajs/storage
---

# ADR-0018 — Storage: files-sdk engine, sealed, disks API

## Context

Files are the one framework capability with no existing owner: `storage: { scoped: true }`
(`10-database.md`, tenancy) and `storage/{tenantId}/...` were specified but no package
or API existed. Building S3/R2/GCS/Azure clients in-house would re-implement 49
provider adapters, presigned URLs, multipart rules and `FilesError` normalization.

## Decision

### D1 — files-sdk@^3.1 is the storage engine, sealed in `@kwivajs/storage`

- `files-sdk` is a **runtime dependency of `@kwivajs/storage` only**.
- Only `packages/storage/src/storage/files-adapter.ts` may import `files-sdk`,
  `files-sdk/*` or any provider peer (`@aws-sdk/*`, `@google-cloud/storage`,
  `@azure/storage-blob`, `@vercel/blob`).
- Provider SDKs are **optional peerDependencies**: a disk that is never imported
  is never bundled; a missing peer surfaces through `kwiva doctor`, not a raw
  `ERR_MODULE_NOT_FOUND`.
- Engine-seal gate learns `files-sdk` (+ subpath prefix) owned by `packages/storage`.

### D2 — Adapter registry, not raw SDK passthrough

`driver` names map to `files-sdk/*` adapter factories through a _closed_ static
registry (`local→fs`, `memory→memory`, `s3→s3`, `gcs→gcs`, `azure→azure`,
`vercel-blob→vercelBlob`). Unknown `driver` names are a config error, never a
silently missing module. Each adapter is imported dynamically, so an S3 disk
never loads the GCS client.

### D3 — Kwiva-owned API surface

App code never sees `Files`, `FilesError`, `FileInfo`, or provider options:

- `storage` namespace and `Storage`/`Disk` classes from `@kwivajs/storage`.
- Methods: `put`, `get`, `head`, `exists`, `delete`, `list`, `listAll`, `search`,
  `copy`, `move`, `url`, `signedUrl`, `signedUploadUrl`, `file`.
- Errors map to Kwiva taxonomy: `STORAGE_NOT_FOUND | STORAGE_CONFLICT |
STORAGE_INVALID | STORAGE_UNAVAILABLE` over the shared `KwivaError` shape.
- `exists()` is `false` only on `NotFound`; auth/permission/transport failures
  throw — deleting an unreadable object is never silently "missing".

### D4 — Disks are configuration, one per concern

`src/config/storage.ts` exports `defineConfig({ default, disks })`. The filename
is the section key (ADR-0013). Named disks hold independent buckets/credentials.
Filesystem roots default to `./storage/<name>` (gitignored); `public` carries
`publicUrl` and never presigneds.

### D5 — Tenant scoping is ambient

Keys are prefixed `{tenantId}/` whenever a tenant scope is active
(`10-database.md`), including bulk `list`/`delete`. Cross-tenant access returns
`STORAGE_NOT_FOUND`, never another tenant's bytes. Unscoped apps are unaffected.

### D6 — Testing is in-memory, with assertions

`storage.fake()` swaps the default disk to the memory adapter and records
uploads. `assertExists`, `assertMissing`, `assertUploaded`, `assertDeleted`
ship with the package; no real buckets in test suites.

### D7 — Browser direct-upload

`signedUploadUrl(key, { maxSize, contentType })` returns a presigned PUT/POST
so browsers upload without a server round-trip. Pairs with `@kwivajs/client`
`useUpload` (multipart body + `FormData`). Server validates the eventual
`storage.head` before persisting a key on a model.

### D8 — No unverified URL lifetimes

`url`/`signedUrl` lifetimes are validated against the adapter's
`capabilities.signedUrl.maxExpiresIn` (S3 hard cap: **7 days / 604800 s**).
Invalid/oversized expiries throw `STORAGE_INVALID` before a request is signed.

### D9 — `storage:sync` for data migration

`kwiva storage:sync <from> <to>` streams every object from one disk to another
(skip-unchanged, `--prune` to delete extras, `--dry-run` previews). Backups and
provider moves are CLI operations, never hand-written.

## Rationale

- Files-SDK is purpose-built: one API over 49 providers, web-standard bodies,
  normalized error codes, conditional operations, presigned-upload contracts,
  in-memory test adapter — all directly reusable.
- Optional-peer model matches ADR-0009's "engine behind one wrapper" rule:
  Kwiva owns the app-facing shape, files-sdk owns provider correctness.

## Consequences

- New dependency `files-sdk@^3.1` in `@kwivajs/storage`; gate learns it.
- `public/` direct serving stays filesystem-only (documented per driver);
  object stores expose `url`/`signedUrl` exclusively.
- `storage/` gitignored; `public/` remains committed as before.
- `assetUrl()` (hashed build assets) lands in the same milestone.
- FTP/SFTP/WebDAV/consumer-cloud adapters are out of v1; the registry makes
  them additive later, no API or ADR change.

**Related**: ADR-0009, ADR-0013, ADR-0020, `docs/research/10-questpie.md`,
archive `data/02-storage.md`.
