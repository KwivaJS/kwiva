# Storage

> Files as a first-class disk abstraction over files-sdk, with tenant safety and
> test fakes. Current state: complete adapter, but guards and defaults need work.

## 1. Model

```
storage (instance)
  └─ disk("default")
      └─ adapter (files-sdk)   ← only engine import site
          └─ local | memory | s3 | gcs | azure | vercel-blob (optional peers)
```

## 2. API

```ts
await storage.put("avatars/1.png", bytes);
await storage.get("avatars/1.png");
await storage.exists("avatars/1.png");
await storage.delete("avatars/1.png");
await storage.list("avatars/");
await storage.url("avatars/1.png");
await storage.signedUrl("avatars/1.png", { expiresIn: 3600 });
await storage.signedUploadUrl("avatars/2.png", { expiresIn: 600 });
```

Tenant scoping: `storage.withTenant("acme")` or the runtime scope prefix.

## 3. Key safety (must fix)

- Keys are normalized and rejected if they contain `..`, absolute paths, null bytes, or escape the tenant root.
- The guard runs on **input and output** for every operation (`get`, `head`, `list`, `delete`, `copy`, `move`), not only `clear()`.
- Returned keys from a provider are validated before being exposed.

## 4. Instance ownership

- The app instance owns configured disks; adapters are created lazily on first use.
- `close()` disposes adapters.
- No module-level storage singleton.
- Recording is off by default; the test fake turns it on.

## 5. Drivers

Files-sdk drivers are optional peer dependencies; a missing driver is a clear error naming the package. Local and memory work without extra deps.

## 6. Assets

A build-time manifest maps logical asset names to hashed files. `assetUrl` reads the manifest (cached after first read), never scans the filesystem per request.

## 7. Uploads

- `maxRequestBodySize` bounds uploads.
- Streaming upload to a disk for large files.
- MIME/extension validation at the route schema.
- Signed upload URLs for direct-to-provider flows.

## 8. Testing

```ts
const storage = createMemoryStorage();
storage.fake();
await storage.put("a.txt", "x");
expect(await storage.get("a.txt")).toBeDefined();
await storage.assertExists("a.txt");
```

## 9. Rules

- No engine types in public signatures.
- No key outside the tenant root.
- No eager adapter construction.
- No unbounded in-memory recording in production.

## 10. Open questions

- **Q-ST1.** One storage per app or per disk handles? (Per app with named disks.)
- **Q-ST2.** Do we support public/private disks with different URL policies? (Yes, section config.)
