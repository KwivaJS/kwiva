// Storage facade + singleton (ADR-0018). `initStorage` configures the shared
// `storage` object; default-disk methods proxy to `disk()`.

import {
  validateStorageConfig,
  type ResolvedDiskConfig,
  type ResolvedStorageConfig,
  type StorageConfig,
} from "../config/storage";
import type {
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
import { FakeDisk, type FakeStorage } from "./fake";

export class Storage {
  private config: ResolvedStorageConfig = validateStorageConfig({});
  private readonly disks = new Map<string, Disk>();
  private fakeDisk: FakeDisk | undefined;

  /** Re-configure the facade, discarding cached disks. */
  configure(config: StorageConfig = {}): void {
    this.config = validateStorageConfig(config);
    this.disks.clear();
    this.fakeDisk = undefined;
  }

  /** Named disk, or the default disk (the fake disk while `fake()` is active). */
  disk(name?: string): Disk {
    if (name === undefined) {
      return this.fakeDisk ?? this.disk(this.config.default);
    }
    const existing = this.disks.get(name);
    if (existing !== undefined) return existing;
    const diskConfig: ResolvedDiskConfig | undefined = this.config.disks[name];
    if (diskConfig === undefined) {
      throw new StorageError(
        "STORAGE_INVALID",
        `unknown storage disk "${name}"`
      );
    }
    const created = new Disk(name, diskConfig, this.config.tenant);
    this.disks.set(name, created);
    return created;
  }

  /** Swap the default disk to an in-memory disk that records calls. */
  fake(): FakeStorage {
    this.fakeDisk ??= new FakeDisk();
    const disk = this.fakeDisk;
    return {
      disk,
      get calls() {
        return disk.calls();
      },
      reset: () => disk.clearCalls(),
      restore: () => {
        if (this.fakeDisk === disk) this.fakeDisk = undefined;
      },
    };
  }

  async capabilities(): Promise<StorageCapabilities> {
    return this.disk().capabilities();
  }

  put(
    key: string,
    body: StorageBody,
    opts?: PutOptions
  ): Promise<UploadResult> {
    return this.disk().put(key, body, opts);
  }

  get(key: string): Promise<StoredFile> {
    return this.disk().get(key);
  }

  download(key: string): Promise<StoredFile> {
    return this.disk().download(key);
  }

  head(key: string): Promise<FileMeta> {
    return this.disk().head(key);
  }

  exists(key: string): Promise<boolean> {
    return this.disk().exists(key);
  }

  delete(key: string): Promise<void> {
    return this.disk().delete(key);
  }

  list(opts?: ListParams): Promise<ListPage> {
    return this.disk().list(opts);
  }

  listAll(opts?: ListParams): Promise<FileMeta[]> {
    return this.disk().listAll(opts);
  }

  search(pattern: string, opts?: SearchParams): Promise<FileMeta[]> {
    return this.disk().search(pattern, opts);
  }

  copy(from: string, to: string): Promise<void> {
    return this.disk().copy(from, to);
  }

  move(from: string, to: string): Promise<void> {
    return this.disk().move(from, to);
  }

  url(key: string, opts?: StorageUrlOptions): Promise<string> {
    return this.disk().url(key, opts);
  }

  signedUrl(key: string, opts?: SignedUrlOptions): Promise<string> {
    return this.disk().signedUrl(key, opts);
  }

  signedUploadUrl(
    key: string,
    opts: SignedUploadOptions
  ): Promise<SignedUpload> {
    return this.disk().signedUploadUrl(key, opts);
  }

  file(key: string): KwivaFileHandle {
    return this.disk().file(key);
  }
}

/** Configure the process-wide storage facade. */
export function initStorage(config: StorageConfig = {}): Storage {
  storage.configure(config);
  return storage;
}

/** The process-wide storage facade (configures on first use with defaults). */
export function getStorage(): Storage {
  return storage;
}

/** Reset the singleton to defaults (tests only). */
export function resetStorage(): void {
  storage.configure({});
}

/** The shared storage facade; call `initStorage(config)` to configure it. */
export const storage: Storage = new Storage();
