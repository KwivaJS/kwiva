// Storage facade (ADR-0018). The instance API is `createStorage()`; the
// exported `storage` object is a deprecated process-wide default kept for
// existing call sites. Every operation delegates to a `StorageValue`, so the
// facade carries no recording log of its own.

import type { StorageConfig } from "../config/storage";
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
import type { Disk } from "./disk";
import { FakeDisk, type FakeStorage } from "./fake";
import { createRecordingView } from "./recording";
import { createStorage, type StorageValue } from "./value";

/** Instance facade over one storage value object. */
export class Storage {
  private value: StorageValue = createStorage();
  private fakeDisk: FakeDisk | undefined;

  /** Re-configure the facade, discarding the previous value and cached disks. */
  configure(config: StorageConfig = {}): void {
    void this.value.dispose();
    if (this.fakeDisk !== undefined) void this.fakeDisk.close();
    this.value = createStorage(config);
    this.fakeDisk = undefined;
  }

  /** Release the default value object; later use fails closed. */
  dispose(): Promise<void> {
    const closing = [this.value.dispose()];
    if (this.fakeDisk !== undefined) closing.push(this.fakeDisk.close());
    this.fakeDisk = undefined;
    return Promise.allSettled(closing).then(() => undefined);
  }

  /** Named disk, or the default disk (the fake disk while `fake()` is active). */
  disk(name?: string): Disk {
    if (name === undefined && this.fakeDisk !== undefined) return this.fakeDisk;
    return this.value.disk(name);
  }

  /** Swap the default disk to an in-memory recording disk. */
  fake(): FakeStorage {
    this.fakeDisk ??= new FakeDisk();
    const disk = this.fakeDisk;
    const view = createRecordingView(disk);
    return {
      disk,
      get calls() {
        return view.calls;
      },
      reset: view.reset,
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

/**
 * Configure the process-wide storage facade.
 * @deprecated Prefer an isolated `createStorage(config)` instance.
 */
export function initStorage(config: StorageConfig = {}): Storage {
  storage.configure(config);
  return storage;
}

/**
 * The process-wide storage facade.
 * @deprecated Prefer an isolated `createStorage(config)` instance.
 */
export function getStorage(): Storage {
  return storage;
}

/**
 * Reset the process-wide facade to defaults (tests only).
 * @deprecated Prefer an isolated `createStorage(config)` instance.
 */
export function resetStorage(): void {
  storage.configure({});
}

/**
 * The shared storage facade; call `initStorage(config)` to configure it.
 * @deprecated Prefer an isolated `createStorage(config)` instance.
 */
export const storage: Storage = new Storage();
