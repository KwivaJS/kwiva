// Kwiva-owned storage contracts (ADR-0018).
//
// Everything in this file is a plain structural type. No engine type ever
// appears here: the only place files-sdk types exist unwrapped is
// `./files-adapter.ts`, which translates to and from these contracts.

/** A body accepted by `Disk.put()` (web-standard bytes + strings). */
export type StorageBody =
  string | Uint8Array | ArrayBuffer | Blob | ReadableStream<Uint8Array>;

/** Object metadata without bytes — the mirror of a `head`/`list` entry. */
export interface FileMeta {
  key: string;
  size: number;
  contentType: string;
  etag?: string;
  lastModified?: number;
  metadata?: Record<string, string>;
}

/** A downloaded object: metadata plus lazy body accessors. */
export interface StoredFile extends FileMeta {
  name: string;
  type: string;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
  stream(): ReadableStream<Uint8Array>;
  blob(): Promise<Blob>;
}

/** What a successful `put()` resolves to (Kwiva-owned, = metadata). */
export type UploadResult = FileMeta;

/** A presigned direct-upload target (PUT with headers or POST with fields). */
export type SignedUpload =
  | { method: "PUT"; url: string; headers?: Record<string, string> }
  | { method: "POST"; url: string; fields: Record<string, string> };

export interface PutOptions {
  contentType?: string;
  metadata?: Record<string, string>;
  cacheControl?: string;
}

export interface ListParams {
  prefix?: string;
  cursor?: string;
  limit?: number;
  delimiter?: string;
}

export interface ListPage {
  items: FileMeta[];
  prefixes?: string[];
  cursor?: string;
}

export interface SearchParams {
  prefix?: string;
  match?: "glob" | "regex" | "substring" | "exact";
  limit?: number;
}

export interface StorageUrlOptions {
  responseContentDisposition?: string;
  responseContentType?: string;
}

export interface SignedUrlOptions extends StorageUrlOptions {
  /** Lifetime in seconds. Validated against the adapter capability cap. */
  expiresIn?: number;
}

export interface SignedUploadOptions {
  /** Lifetime in seconds. Validated against the adapter capability cap. */
  expiresIn: number;
  contentType?: string;
  maxSize?: number;
  minSize?: number;
}

/** Kwiva-owned view of the engine capability snapshot. */
export interface StorageCapabilities {
  publicUrl: boolean;
  signedUrl: { supported: boolean; maxExpiresIn?: number };
  signedUpload: {
    supported: boolean;
    maxSize: boolean;
    contentType: boolean;
    maxExpiresIn?: number;
  };
}

/** The sealed adapter's Kwiva-typed surface. `Disk` only sees this. */
export interface StorageAdapter {
  readonly name: string;
  readonly capabilities: StorageCapabilities;
  /** Release provider resources; called once when the owning disk closes. */
  close?(): void | Promise<void>;
  upload(
    key: string,
    body: StorageBody,
    opts?: PutOptions
  ): Promise<UploadResult>;
  download(key: string): Promise<StoredFile>;
  head(key: string): Promise<FileMeta>;
  exists(key: string): Promise<boolean>;
  delete(key: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  list(opts?: ListParams): Promise<ListPage>;
  listAll(opts?: ListParams): Promise<FileMeta[]>;
  search(pattern: string, opts?: SearchParams): Promise<FileMeta[]>;
  url(key: string, opts?: StorageUrlOptions): Promise<string>;
  signedUrl(key: string, opts: SignedUrlOptions): Promise<string>;
  signedUploadUrl(
    key: string,
    opts: SignedUploadOptions
  ): Promise<SignedUpload>;
}

/**
 * How a disk obtains its adapter: a ready adapter, a pending one, or a lazy
 * factory resolved on first use (the factory form keeps construction inert).
 */
export type StorageAdapterSource =
  StorageAdapter | Promise<StorageAdapter> | (() => Promise<StorageAdapter>);

/** One recorded operation on a `Disk` (used by `storage.fake()` assertions). */
export interface StorageCall {
  method:
    | "put"
    | "get"
    | "download"
    | "head"
    | "exists"
    | "delete"
    | "list"
    | "listAll"
    | "search"
    | "copy"
    | "move"
    | "clear"
    | "url"
    | "signedUrl"
    | "signedUploadUrl";
  key?: string;
  from?: string;
  to?: string;
  options?: unknown;
}

/** The app-facing disk surface, shared by `Disk` and its scoped/recording views. */
export interface DiskLike {
  readonly name: string;
  capabilities(): Promise<StorageCapabilities>;
  /** Qualify a caller key with this disk's tenant root. */
  qualify(key: string): string;
  calls(): readonly StorageCall[];
  clearCalls(): void;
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
  clear(): Promise<number>;
  url(key: string, opts?: StorageUrlOptions): Promise<string>;
  signedUrl(key: string, opts?: SignedUrlOptions): Promise<string>;
  signedUploadUrl(
    key: string,
    opts: SignedUploadOptions
  ): Promise<SignedUpload>;
  file(key: string): KwivaFileHandle;
}

/** File-handle surface returned by `Disk.file(key)`. */
export interface KwivaFileHandle {
  readonly key: string;
  put(body: StorageBody, opts?: PutOptions): Promise<UploadResult>;
  get(): Promise<StoredFile>;
  head(): Promise<FileMeta>;
  exists(): Promise<boolean>;
  delete(): Promise<void>;
  url(opts?: StorageUrlOptions): Promise<string>;
  signedUrl(opts: SignedUrlOptions): Promise<string>;
  signedUploadUrl(opts: SignedUploadOptions): Promise<SignedUpload>;
  copyTo(destinationKey: string): Promise<void>;
  moveTo(destinationKey: string): Promise<void>;
}
