// Disk — the app-facing file API (ADR-0018 D3/D5/D8). Owns tenant key
// qualification, signed-URL capability checks and a small call log for
// `storage.fake()` assertions. All provider work is delegated to the
// Kwiva-typed `StorageAdapter`; no engine type is named here. Adapters are
// created lazily on first use and released by `close()`.

import { currentTenant, tenantKeyToken } from "@kwivajs/core";

import type {
  ResolvedDiskConfig,
  StorageTenantConfig,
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
  StorageAdapter,
  StorageAdapterSource,
  StorageBody,
  StorageCall,
  StorageCapabilities,
  StorageUrlOptions,
  StoredFile,
  UploadResult,
} from "./contracts";
import { StorageError } from "./errors";
import { createFilesAdapter } from "./files-adapter";
import {
  assertSafeKey,
  assertSafePrefix,
  assertWithinScope,
  scopeKey,
  scopePrefix,
} from "./scope";

const DEFAULT_SIGNED_TTL = 3600;

/** Optional behaviour of a disk instance. Recording is off by default. */
export interface DiskOptions {
  /** Keep an in-memory call log; tests opt in, production never does. */
  record?: boolean;
}

/** A single configured disk. Obtain one via `storage.disk(name)`. */
export class Disk {
  private adapterPromise: Promise<StorageAdapter> | undefined;
  private readonly adapterSource: StorageAdapterSource;
  private readonly recorded: StorageCall[] = [];
  private readonly recording: boolean;
  private closed = false;

  constructor(
    readonly name: string,
    readonly config: ResolvedDiskConfig,
    readonly tenant?: Required<StorageTenantConfig>,
    adapter?: StorageAdapterSource,
    options: DiskOptions = {}
  ) {
    this.recording = options.record ?? false;
    this.adapterSource = adapter ?? (() => createFilesAdapter(name, config));
  }

  /** Resolve the underlying adapter, creating it on first use. */
  adapter(): Promise<StorageAdapter> {
    return this.load();
  }

  /** Capability snapshot of the underlying adapter (for capability checks). */
  async capabilities(): Promise<StorageCapabilities> {
    return (await this.load()).capabilities;
  }

  /** Release the adapter (if it was ever created); later use fails closed. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const pending = this.adapterPromise;
    this.adapterPromise = undefined;
    this.recorded.length = 0;
    if (pending === undefined) return;
    let adapter: StorageAdapter;
    try {
      adapter = await pending;
    } catch {
      return; // Never created: nothing to dispose.
    }
    await adapter.close?.();
  }

  private load(): Promise<StorageAdapter> {
    if (this.closed) {
      const message = `disk "${this.name}" is closed`;
      return Promise.reject(new StorageError("STORAGE_UNAVAILABLE", message));
    }
    if (this.adapterPromise === undefined) {
      const source = this.adapterSource;
      this.adapterPromise =
        typeof source === "function" ? source() : Promise.resolve(source);
    }
    return this.adapterPromise;
  }

  /** Tenant prefix for this disk; "" when tenancy is off. */
  private tenantRoot(): string {
    if (this.tenant?.scoped !== true) return "";
    const scope = currentTenant();
    if (scope === undefined) {
      throw new StorageError(
        "STORAGE_TENANT_REQUIRED",
        `disk "${this.name}" requires an active tenant scope`
      );
    }
    const tenantId = tenantKeyToken(scope.tenantId);
    if (tenantId === "" || tenantId === ".." || tenantId === ".") {
      throw new StorageError(
        "STORAGE_INVALID",
        `invalid tenant id for disk "${this.name}"`
      );
    }
    const namespace = this.tenant.prefix.replace(/\/+$/, "");
    assertSafePrefix(namespace);
    return namespace === "" ? tenantId : `${namespace}/${tenantId}`;
  }

  /** Apply the ambient tenant scope to a caller key via the one key helper. */
  qualify(key: string): string {
    return scopeKey(this.tenantRoot(), key);
  }

  /** Add the tenant root to a prefix-based query, defaulting to all tenant files. */
  private qualifyPrefixOptions<T extends { prefix?: string }>(
    opts?: T
  ): T | undefined {
    const root = this.tenantRoot();
    if (root === "" && (opts?.prefix === undefined || opts.prefix === "")) {
      return opts;
    }
    const prefix = scopePrefix(root, opts?.prefix ?? "");
    return { ...(opts ?? {}), prefix } as T;
  }

  /** Validate metadata keys coming back from a provider before exposing them. */
  private guardMeta<T extends FileMeta>(meta: T): T {
    assertWithinScope(meta.key, this.tenantRoot());
    return meta;
  }

  private guardPage(page: ListPage): ListPage {
    const root = this.tenantRoot();
    const guarded: ListPage = {
      ...page,
      items: page.items.map((item) => this.guardMeta(item)),
    };
    if (page.prefixes !== undefined) {
      guarded.prefixes = page.prefixes.map((prefix) => {
        if (prefix !== "") assertWithinScope(prefix, root);
        return prefix;
      });
    }
    return guarded;
  }

  /** Recorded operations (empty unless the disk was created with recording). */
  calls(): readonly StorageCall[] {
    return [...this.recorded];
  }

  /** Drop the call log (used by `FakeStorage.reset()`). */
  clearCalls(): void {
    this.recorded.length = 0;
  }

  async put(
    key: string,
    body: StorageBody,
    opts?: PutOptions
  ): Promise<UploadResult> {
    const qualified = this.qualify(key);
    this.record({
      method: "put",
      key: qualified,
      options: { ...(opts ?? {}), body },
    });
    return this.guardMeta(
      await (await this.load()).upload(qualified, body, opts)
    );
  }

  async get(key: string): Promise<StoredFile> {
    const qualified = this.qualify(key);
    this.record({ method: "get", key: qualified });
    return this.guardMeta(await (await this.load()).download(qualified));
  }

  /** Alias of `get()` with an explicit download verb in the call log. */
  async download(key: string): Promise<StoredFile> {
    const qualified = this.qualify(key);
    this.record({ method: "download", key: qualified });
    return this.guardMeta(await (await this.load()).download(qualified));
  }

  async head(key: string): Promise<FileMeta> {
    const qualified = this.qualify(key);
    this.record({ method: "head", key: qualified });
    return this.guardMeta(await (await this.load()).head(qualified));
  }

  async exists(key: string): Promise<boolean> {
    const qualified = this.qualify(key);
    this.record({ method: "exists", key: qualified });
    return (await this.load()).exists(qualified);
  }

  async delete(key: string): Promise<void> {
    const qualified = this.qualify(key);
    this.record({ method: "delete", key: qualified });
    await (await this.load()).delete(qualified);
  }

  async list(opts?: ListParams): Promise<ListPage> {
    this.record({ method: "list", options: opts });
    return this.guardPage(
      await (await this.load()).list(this.qualifyListOptions(opts))
    );
  }

  async listAll(opts?: ListParams): Promise<FileMeta[]> {
    this.record({ method: "listAll", options: opts });
    const files = await (
      await this.load()
    ).listAll(this.qualifyListOptions(opts));
    return files.map((file) => this.guardMeta(file));
  }

  async search(pattern: string, opts?: SearchParams): Promise<FileMeta[]> {
    this.record({ method: "search", options: opts });
    const files = await (
      await this.load()
    ).search(pattern, this.qualifyPrefixOptions(opts));
    return files.map((file) => this.guardMeta(file));
  }

  async copy(from: string, to: string): Promise<void> {
    const source = this.qualify(from);
    const destination = this.qualify(to);
    this.record({ method: "copy", from: source, to: destination });
    await (await this.load()).copy(source, destination);
  }

  async move(from: string, to: string): Promise<void> {
    const source = this.qualify(from);
    const destination = this.qualify(to);
    this.record({ method: "move", from: source, to: destination });
    await (await this.load()).move(source, destination);
  }

  /** Delete every object in this disk's tenant root (admin/CLI use). */
  async clear(): Promise<number> {
    const adapter = await this.load();
    const root = scopePrefix(this.tenantRoot());
    const files = await adapter.listAll(
      root === "" ? undefined : { prefix: root }
    );
    for (const file of files) {
      assertWithinScope(file.key, root);
      await adapter.delete(file.key);
    }
    this.record({ method: "clear", options: { count: files.length } });
    return files.length;
  }

  async url(key: string, opts?: StorageUrlOptions): Promise<string> {
    const qualified = this.qualify(key);
    this.record({ method: "url", key: qualified, options: opts });
    if (this.config.publicUrl !== undefined) {
      const base = this.config.publicUrl.replace(/\/+$/, "");
      const path = qualified.split("/").map(encodeURIComponent).join("/");
      return `${base}/${path}`;
    }
    return (await this.load()).url(qualified, opts);
  }

  async signedUrl(key: string, opts: SignedUrlOptions = {}): Promise<string> {
    const qualified = this.qualify(key);
    this.record({ method: "signedUrl", key: qualified, options: opts });
    const adapter = await this.load();
    const expiresIn = this.validateExpiry(
      opts.expiresIn ?? DEFAULT_SIGNED_TTL,
      adapter.capabilities.signedUrl,
      "signedUrl"
    );
    return adapter.signedUrl(qualified, { ...opts, expiresIn });
  }

  async signedUploadUrl(
    key: string,
    opts: SignedUploadOptions
  ): Promise<SignedUpload> {
    const qualified = this.qualify(key);
    this.record({ method: "signedUploadUrl", key: qualified, options: opts });
    const adapter = await this.load();
    const caps = adapter.capabilities.signedUpload;
    if (!caps.supported) {
      throw new StorageError(
        "STORAGE_INVALID",
        `disk "${this.name}" does not support signed upload URLs`
      );
    }
    const expiresIn = this.validateExpiry(
      opts.expiresIn,
      { supported: caps.supported, maxExpiresIn: caps.maxExpiresIn },
      "signedUploadUrl"
    );
    if (opts.maxSize !== undefined && !caps.maxSize) {
      throw new StorageError(
        "STORAGE_INVALID",
        `disk "${this.name}" cannot enforce maxSize on signed uploads`
      );
    }
    if (opts.contentType !== undefined && !caps.contentType) {
      throw new StorageError(
        "STORAGE_INVALID",
        `disk "${this.name}" cannot bind contentType on signed uploads`
      );
    }
    return adapter.signedUploadUrl(qualified, { ...opts, expiresIn });
  }

  /** Convenience handle bound to one key (validated eagerly). */
  file(key: string): KwivaFileHandle {
    assertSafeKey(key);
    const self = this;
    return {
      key,
      put: (body, opts) => self.put(key, body, opts),
      get: () => self.get(key),
      head: () => self.head(key),
      exists: () => self.exists(key),
      delete: () => self.delete(key),
      url: (opts) => self.url(key, opts),
      signedUrl: (opts) => self.signedUrl(key, opts),
      signedUploadUrl: (opts) => self.signedUploadUrl(key, opts),
      copyTo: (destinationKey) => self.copy(key, destinationKey),
      moveTo: (destinationKey) => self.move(key, destinationKey),
    };
  }

  private qualifyListOptions(opts?: ListParams): ListParams | undefined {
    return this.qualifyPrefixOptions(opts);
  }

  private validateExpiry(
    expiresIn: number,
    capability: { supported: boolean; maxExpiresIn?: number },
    verb: string
  ): number {
    if (!capability.supported) {
      throw new StorageError(
        "STORAGE_INVALID",
        `disk "${this.name}" does not support ${verb}`
      );
    }
    if (!Number.isInteger(expiresIn) || expiresIn <= 0) {
      throw new StorageError(
        "STORAGE_INVALID",
        `${verb} expiresIn must be a positive integer number of seconds`
      );
    }
    const cap = capability.maxExpiresIn;
    if (cap !== undefined && expiresIn > cap) {
      throw new StorageError(
        "STORAGE_INVALID",
        `${verb} expiresIn ${expiresIn}s exceeds the ${cap}s capability cap on disk "${this.name}"`
      );
    }
    return expiresIn;
  }

  private record(call: StorageCall): void {
    if (!this.recording) return;
    this.recorded.push(call);
  }
}
