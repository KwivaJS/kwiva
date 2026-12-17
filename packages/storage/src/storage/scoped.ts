// Tenant-bound disk view. Every operation re-enters the explicit tenant scope
// so key qualification cannot pick up an unrelated ambient tenant.

import { runWithTenant } from "@kwivajs/core";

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
  StorageCall,
  StorageCapabilities,
  StorageUrlOptions,
  StoredFile,
  UploadResult,
} from "./contracts";

/** A disk whose calls run under a fixed tenant id. */
export class ScopedDisk implements DiskLike {
  constructor(
    readonly inner: DiskLike,
    readonly tenantId: string
  ) {}

  get name(): string {
    return this.inner.name;
  }

  private run<T>(fn: () => T): T {
    return runWithTenant({ tenantId: this.tenantId }, fn);
  }

  capabilities(): Promise<StorageCapabilities> {
    return this.run(() => this.inner.capabilities());
  }

  qualify(key: string): string {
    return this.run(() => this.inner.qualify(key));
  }

  calls(): readonly StorageCall[] {
    return this.inner.calls();
  }

  clearCalls(): void {
    this.inner.clearCalls();
  }

  put(
    key: string,
    body: StorageBody,
    opts?: PutOptions
  ): Promise<UploadResult> {
    return this.run(() => this.inner.put(key, body, opts));
  }

  get(key: string): Promise<StoredFile> {
    return this.run(() => this.inner.get(key));
  }

  download(key: string): Promise<StoredFile> {
    return this.run(() => this.inner.download(key));
  }

  head(key: string): Promise<FileMeta> {
    return this.run(() => this.inner.head(key));
  }

  exists(key: string): Promise<boolean> {
    return this.run(() => this.inner.exists(key));
  }

  delete(key: string): Promise<void> {
    return this.run(() => this.inner.delete(key));
  }

  list(opts?: ListParams): Promise<ListPage> {
    return this.run(() => this.inner.list(opts));
  }

  listAll(opts?: ListParams): Promise<FileMeta[]> {
    return this.run(() => this.inner.listAll(opts));
  }

  search(pattern: string, opts?: SearchParams): Promise<FileMeta[]> {
    return this.run(() => this.inner.search(pattern, opts));
  }

  copy(from: string, to: string): Promise<void> {
    return this.run(() => this.inner.copy(from, to));
  }

  move(from: string, to: string): Promise<void> {
    return this.run(() => this.inner.move(from, to));
  }

  clear(): Promise<number> {
    return this.run(() => this.inner.clear());
  }

  url(key: string, opts?: StorageUrlOptions): Promise<string> {
    return this.run(() => this.inner.url(key, opts));
  }

  signedUrl(key: string, opts?: SignedUrlOptions): Promise<string> {
    return this.run(() => this.inner.signedUrl(key, opts));
  }

  signedUploadUrl(
    key: string,
    opts: SignedUploadOptions
  ): Promise<SignedUpload> {
    return this.run(() => this.inner.signedUploadUrl(key, opts));
  }

  /** Rebind the handle to this scoped disk (not to the wrapped inner disk). */
  file(key: string): KwivaFileHandle {
    return {
      key,
      put: (body, opts) => this.put(key, body, opts),
      get: () => this.get(key),
      head: () => this.head(key),
      exists: () => this.exists(key),
      delete: () => this.delete(key),
      url: (opts) => this.url(key, opts),
      signedUrl: (opts) => this.signedUrl(key, opts),
      signedUploadUrl: (opts) => this.signedUploadUrl(key, opts),
      copyTo: (destinationKey) => this.copy(key, destinationKey),
      moveTo: (destinationKey) => this.move(key, destinationKey),
    };
  }
}
