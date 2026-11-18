// Sealed files-sdk adapter (ADR-0018 D1/D2). This is the ONLY file in the
// package that imports `files-sdk` or any `files-sdk/*` subpath. Everything it
// exports speaks Kwiva-owned contracts; no engine type crosses this boundary.

import {
  Files,
  FilesError,
  type Adapter,
  type FileInfo,
  type StoredFile as EngineStoredFile,
} from "files-sdk";

import type { ResolvedDiskConfig } from "../config/storage";
import { StorageError, type StorageErrorCode } from "./errors";
import type {
  FileMeta,
  ListPage,
  ListParams,
  PutOptions,
  SearchParams,
  SignedUpload,
  SignedUploadOptions,
  SignedUrlOptions,
  StorageAdapter,
  StorageBody,
  StorageCapabilities,
  StorageUrlOptions,
  StoredFile,
  UploadResult,
} from "./contracts";

type DriverLoader = (config: ResolvedDiskConfig) => Promise<Adapter>;

/** Closed static registry — unknown drivers never reach a dynamic import. */
const DRIVER_REGISTRY: Readonly<Record<string, DriverLoader>> = {
  local: async (config) =>
    (await import("files-sdk/fs")).fs({
      root: config.root ?? "./storage/app",
      ...(config.publicUrl === undefined
        ? {}
        : { urlBaseUrl: config.publicUrl }),
    }),
  memory: async () => (await import("files-sdk/memory")).memory(),
  s3: async (config) =>
    (await import("files-sdk/s3")).s3(config.options as never),
  gcs: async (config) =>
    (await import("files-sdk/gcs")).gcs(config.options as never),
  azure: async (config) =>
    (await import("files-sdk/azure")).azure(config.options as never),
  "vercel-blob": async (config) =>
    (await import("files-sdk/vercel-blob")).vercelBlob(config.options as never),
};

const CODE_MAP: Readonly<Record<string, StorageErrorCode>> = {
  NotFound: "STORAGE_NOT_FOUND",
  Conflict: "STORAGE_CONFLICT",
  ReadOnly: "STORAGE_CONFLICT",
  Invalid: "STORAGE_INVALID",
  Unsupported: "STORAGE_INVALID",
  Unauthorized: "STORAGE_UNAVAILABLE",
  Provider: "STORAGE_UNAVAILABLE",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Map a FilesError (or unknown throw) to the Kwiva storage taxonomy. */
export function mapFilesError(error: unknown): StorageError {
  if (error instanceof FilesError) {
    const code = CODE_MAP[error.code] ?? "STORAGE_UNAVAILABLE";
    return new StorageError(code, error.message, { cause: error });
  }
  // Cross-bundle FilesError instances still satisfy `instanceof` via the
  // SDK's Symbol.for brand; this covers plain errors from a provider wrapper.
  if (isRecord(error) && typeof error.code === "string") {
    const code = CODE_MAP[error.code];
    if (code !== undefined) {
      return new StorageError(
        code,
        typeof error.message === "string" ? error.message : error.code,
        { cause: error }
      );
    }
  }
  return new StorageError(
    "STORAGE_UNAVAILABLE",
    error instanceof Error ? error.message : String(error),
    { cause: error }
  );
}

async function call<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw mapFilesError(error);
  }
}

function toFileMeta(info: FileInfo): FileMeta {
  const meta: FileMeta = {
    key: info.key,
    size: info.size,
    contentType: info.contentType,
  };
  if (info.etag !== undefined) meta.etag = info.etag;
  if (info.lastModified !== undefined) meta.lastModified = info.lastModified;
  if (info.metadata !== undefined) meta.metadata = { ...info.metadata };
  return meta;
}

function toStoredFile(file: EngineStoredFile): StoredFile {
  return {
    ...toFileMeta(file),
    name: file.name,
    type: file.type,
    arrayBuffer: () => file.arrayBuffer(),
    text: () => file.text(),
    stream: () => file.stream(),
    blob: () => file.blob(),
  };
}

function toUploadOptions(opts?: PutOptions) {
  if (opts === undefined) return undefined;
  const out: PutOptions = {};
  if (opts.contentType !== undefined) out.contentType = opts.contentType;
  if (opts.metadata !== undefined) out.metadata = { ...opts.metadata };
  if (opts.cacheControl !== undefined) out.cacheControl = opts.cacheControl;
  return out;
}

function toListOptions(opts?: ListParams) {
  if (opts === undefined) return undefined;
  const out: ListParams = {};
  if (opts.prefix !== undefined) out.prefix = opts.prefix;
  if (opts.cursor !== undefined) out.cursor = opts.cursor;
  if (opts.limit !== undefined) out.limit = opts.limit;
  if (opts.delimiter !== undefined) out.delimiter = opts.delimiter;
  return out;
}

function toUrlOptions(opts?: StorageUrlOptions) {
  if (opts === undefined) return undefined;
  const out: StorageUrlOptions = {};
  if (opts.responseContentDisposition !== undefined) {
    out.responseContentDisposition = opts.responseContentDisposition;
  }
  if (opts.responseContentType !== undefined) {
    out.responseContentType = opts.responseContentType;
  }
  return out;
}

function toSearchOptions(opts?: SearchParams) {
  if (opts === undefined) return undefined;
  const out: {
    prefix?: string;
    match?: "glob" | "regex" | "substring" | "exact";
    maxResults?: number;
  } = {};
  if (opts.prefix !== undefined) out.prefix = opts.prefix;
  if (opts.match !== undefined) out.match = opts.match;
  if (opts.limit !== undefined) out.maxResults = opts.limit;
  return out;
}

function capabilitiesOf(files: Files): StorageCapabilities {
  const caps = files.capabilities;
  return {
    publicUrl: caps.publicUrl,
    signedUrl: {
      supported: caps.signedUrl.supported,
      ...(caps.signedUrl.maxExpiresIn === undefined
        ? {}
        : { maxExpiresIn: caps.signedUrl.maxExpiresIn }),
    },
    signedUpload: {
      supported: caps.signedUpload.supported,
      maxSize: caps.signedUpload.maxSize,
      contentType: caps.signedUpload.contentType,
      ...(caps.signedUpload.maxExpiresIn === undefined
        ? {}
        : { maxExpiresIn: caps.signedUpload.maxExpiresIn }),
    },
  };
}

async function loadAdapter(
  name: string,
  config: ResolvedDiskConfig
): Promise<Adapter> {
  const loader = DRIVER_REGISTRY[config.driver];
  if (loader === undefined) {
    throw new StorageError(
      "STORAGE_INVALID",
      `unknown storage driver "${config.driver}" for disk "${name}"`
    );
  }
  try {
    return await loader(config);
  } catch (error) {
    if (error instanceof StorageError) throw error;
    throw new StorageError(
      "STORAGE_UNAVAILABLE",
      `storage driver "${config.driver}" (disk "${name}") could not be loaded; ` +
        `install its optional provider peer dependency`,
      { cause: error }
    );
  }
}

/** Build the Kwiva-typed adapter behind a configured disk. */
export async function createFilesAdapter(
  name: string,
  config: ResolvedDiskConfig
): Promise<StorageAdapter> {
  const files = new Files({ adapter: await loadAdapter(name, config) });
  const capabilities = capabilitiesOf(files);
  return {
    name,
    capabilities,
    upload: async (
      key,
      body: StorageBody,
      opts?: PutOptions
    ): Promise<UploadResult> =>
      toFileMeta(
        await call(() => files.upload(key, body, toUploadOptions(opts)))
      ),
    download: async (key): Promise<StoredFile> =>
      toStoredFile(await call(() => files.download(key))),
    head: async (key): Promise<FileMeta> =>
      toFileMeta(await call(() => files.head(key))),
    exists: async (key): Promise<boolean> => {
      try {
        return await files.exists(key);
      } catch (error) {
        const mapped = mapFilesError(error);
        // A missing object is the only "false"; auth/transport failures throw.
        if (mapped.storageCode === "STORAGE_NOT_FOUND") return false;
        throw mapped;
      }
    },
    delete: (key): Promise<void> => call(() => files.delete(key)),
    copy: (from, to): Promise<void> => call(() => files.copy(from, to)),
    move: (from, to): Promise<void> => call(() => files.move(from, to)),
    list: async (opts?: ListParams): Promise<ListPage> => {
      const page = await call(() => files.list(toListOptions(opts)));
      const result: ListPage = { items: page.items.map(toFileMeta) };
      if (page.prefixes !== undefined) result.prefixes = [...page.prefixes];
      if (page.cursor !== undefined) result.cursor = page.cursor;
      return result;
    },
    listAll: async (opts?: ListParams): Promise<FileMeta[]> => {
      const out: FileMeta[] = [];
      for await (const info of files.listAll(toListOptions(opts))) {
        out.push(toFileMeta(info));
      }
      return out;
    },
    search: async (pattern, opts?: SearchParams): Promise<FileMeta[]> => {
      const out: FileMeta[] = [];
      for await (const info of files.search(pattern, toSearchOptions(opts))) {
        out.push(toFileMeta(info));
      }
      return out;
    },
    url: (key, opts?: StorageUrlOptions): Promise<string> =>
      call(() => files.url(key, toUrlOptions(opts))),
    signedUrl: (key, opts: SignedUrlOptions): Promise<string> =>
      call(() =>
        files.url(key, {
          ...toUrlOptions(opts),
          expiresIn: opts.expiresIn ?? 3600,
        })
      ),
    signedUploadUrl: (key, opts: SignedUploadOptions): Promise<SignedUpload> =>
      call(() => files.signedUploadUrl(key, opts)),
  };
}

/** A memory-backed adapter, used by `storage.fake()` (no network, no peers). */
export function createMemoryAdapter(): Promise<StorageAdapter> {
  return createFilesAdapter("memory", { driver: "memory" });
}
