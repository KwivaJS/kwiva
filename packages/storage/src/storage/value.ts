// Value-object storage facade (ADR-0018). `createStorage` returns an isolated
// instance with explicit tenant scopes, opt-in recording and `dispose()`.
// The process-wide `Storage` singleton is a thin shim over one default value.

import { validateStorageConfig, type StorageConfig } from "../config/storage";
import type {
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
  StorageBody,
  StorageCapabilities,
  StorageUrlOptions,
  StoredFile,
  UploadResult,
} from "./contracts";
import { Disk } from "./disk";
import { StorageError } from "./errors";
import {
  createRecordingView,
  RecordingDisk,
  type RecordingView,
} from "./recording";
import { assertSafeKey } from "./scope";
import { ScopedDisk } from "./scoped";

/** Per-instance behaviour. Recording is off unless explicitly requested. */
export interface CreateStorageOptions {
  /** Keep an unbounded in-memory call log — tests only, never production. */
  record?: boolean;
}

/** Default-disk operation surface shared by value and scoped views. */
interface StorageMethods {
  capabilities(): Promise<StorageCapabilities>;
  put(key: string, body: StorageBody, opts?: PutOptions): Promise<UploadResult>;
  get(key: string): Promise<StoredFile>;
  download(key: string): Promise<StoredFile>;
  head(key: string): Promise<FileMeta>;
  exists(key: string): Promise<boolean>;
  delete(key: string): Promise<void>;
  list(opts?: ListParams): Promise<ListPage>;
  listAll(opts?: ListParams): Promise<FileMeta[]>;
  search(pattern: string, opts?: SearchParams): Promise<FileMeta[]>;
  copy(from: string, to: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  url(key: string, opts?: StorageUrlOptions): Promise<string>;
  signedUrl(key: string, opts?: SignedUrlOptions): Promise<string>;
  signedUploadUrl(
    key: string,
    opts: SignedUploadOptions
  ): Promise<SignedUpload>;
  file(key: string): KwivaFileHandle;
}

/** An isolated, disposable storage facade. */
export interface StorageValue extends StorageMethods {
  disk(name?: string): Disk;
  /** All operations run under `tenantId`, including `disk()` handles. */
  withTenant(tenantId: string): ScopedStorage;
  /** Opt into a recording-enabled disk with assertions. */
  recording(): RecordingView;
  /** Close cached disks; later use of this value fails closed. */
  dispose(): Promise<void>;
}

/** A tenant-bound view of a storage value. */
export interface ScopedStorage extends StorageMethods {
  readonly tenantId: string;
  disk(name?: string): DiskLike;
}

type DiskGetter = (name?: string) => DiskLike;

function makeMethods(disk: DiskGetter): StorageMethods {
  return {
    capabilities: () => disk().capabilities(),
    put: (key, body, opts) => disk().put(key, body, opts),
    get: (key) => disk().get(key),
    download: (key) => disk().download(key),
    head: (key) => disk().head(key),
    exists: (key) => disk().exists(key),
    delete: (key) => disk().delete(key),
    list: (opts) => disk().list(opts),
    listAll: (opts) => disk().listAll(opts),
    search: (pattern, opts) => disk().search(pattern, opts),
    copy: (from, to) => disk().copy(from, to),
    move: (from, to) => disk().move(from, to),
    url: (key, opts) => disk().url(key, opts),
    signedUrl: (key, opts) => disk().signedUrl(key, opts),
    signedUploadUrl: (key, opts) => disk().signedUploadUrl(key, opts),
    file: (key) => disk().file(key),
  };
}

function createScopedStorage(
  base: DiskGetter,
  tenantId: string
): ScopedStorage {
  const scoped = new Map<string, DiskLike>();
  const disk: DiskGetter = (name) => {
    const cacheKey = name ?? "";
    const existing = scoped.get(cacheKey);
    if (existing !== undefined) return existing;
    const created = base(name);
    scoped.set(cacheKey, created);
    return created;
  };
  return { tenantId, disk, ...makeMethods(disk) };
}

/** Create an isolated storage value object with an empty, unrecorded log. */
export function createStorage(
  config: StorageConfig = {},
  options: CreateStorageOptions = {}
): StorageValue {
  const resolved = validateStorageConfig(config);
  const disks = new Map<string, Disk>();
  const record = options.record ?? false;
  let disposed = false;

  const ensureOpen = (): void => {
    if (disposed) {
      throw new StorageError(
        "STORAGE_UNAVAILABLE",
        "this storage instance has been disposed"
      );
    }
  };

  const disk = (name?: string): Disk => {
    ensureOpen();
    const selected = name ?? resolved.default;
    const existing = disks.get(selected);
    if (existing !== undefined) return existing;
    const diskConfig = resolved.disks[selected];
    if (diskConfig === undefined) {
      throw new StorageError(
        "STORAGE_INVALID",
        `unknown storage disk "${selected}"`
      );
    }
    const created = new Disk(selected, diskConfig, resolved.tenant, undefined, {
      record,
    });
    disks.set(selected, created);
    return created;
  };

  return {
    ...makeMethods(disk),
    disk,
    withTenant: (tenantId) => {
      ensureOpen();
      if (typeof tenantId !== "string" || tenantId === "") {
        throw new StorageError(
          "STORAGE_INVALID",
          "tenant id must be a non-empty string"
        );
      }
      assertSafeKey(tenantId, "tenant id");
      return createScopedStorage(
        (name) => new ScopedDisk(disk(name), tenantId),
        tenantId
      );
    },
    recording: () => {
      ensureOpen();
      const base = disk();
      const view = new RecordingDisk(base.name, base.config, base.tenant, () =>
        base.adapter()
      );
      return createRecordingView(view);
    },
    dispose: () => {
      if (disposed) return Promise.resolve();
      disposed = true;
      const open = [...disks.values()];
      disks.clear();
      return Promise.allSettled(open.map((entry) => entry.close())).then(
        () => undefined
      );
    },
  };
}
