// Static asset serving: one safe, cache-aware file responder for the HTTP
// pipeline. Path resolution, conditional requests, precompressed variants and
// single byte ranges live here so every mount point shares the same traversal
// and caching behavior.

import { bunNormalizePath, bunResolvePath } from "@kwivajs/core/bun-native";

import { etag } from "etag";
import { fresh } from "fresh";
import { lookup } from "mime-types";
import Negotiator from "negotiator";
import { parse as parseRange } from "range-parser";

/** Options accepted by `serveAsset`. */
export interface StaticAssetOptions {
  /** Directory every resolved path must stay inside (absolute or cwd-relative). */
  root: string;
  /** File names tried for directory requests (default `["index.html"]`). */
  indexNames?: string[];
  /** Precompressed variants keyed by encoding, e.g. `{ gzip: ".gz", br: ".br" }`. */
  encodings?: Record<string, string>;
  /** `Cache-Control: max-age` in seconds. */
  maxAge?: number;
  /** Return `undefined` for misses instead of a 404 response. */
  fallthrough?: boolean;
  /** Extra response headers; they override the generated defaults. */
  headers?: Record<string, string>;
}

type AssetStats = Awaited<ReturnType<ReturnType<typeof Bun.file>["stat"]>>;

interface AssetFile {
  path: string;
  stats: AssetStats;
}

interface AssetRepresentation extends AssetFile {
  encoding?: string;
}

interface ByteRange {
  start: number;
  end: number;
}

const DEFAULT_INDEX_NAMES: readonly string[] = ["index.html"];

/** True when `child` is `parent` or lives below it (trailing-separator safe). */
function isInside(parent: string, child: string): boolean {
  const root = bunNormalizePath(parent);
  const target = bunNormalizePath(child);
  if (target === root) return true;
  const prefix = root.endsWith("/") ? root : `${root}/`;
  return target.startsWith(prefix);
}

/**
 * Decode the URL pathname exactly once and resolve it inside `root`. Rejects
 * malformed escapes, null bytes, backslashes (a separator on Windows) and any
 * `..` segment; the prefix check is the final guard against escapes.
 */
function resolveRequestPath(
  root: string,
  pathname: string
): string | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return undefined;
  const segments = decoded
    .split("/")
    .filter((part) => part !== "" && part !== ".");
  if (segments.some((part) => part === "..")) return undefined;
  const rootPath = bunResolvePath(root);
  const target = bunResolvePath(rootPath, ...segments);
  return isInside(rootPath, target) ? target : undefined;
}

/** Stat one path, returning it only when it is a regular file. */
async function fileAt(path: string): Promise<AssetFile | undefined> {
  try {
    const stats = await Bun.file(path).stat();
    return stats.isFile() ? { path, stats } : undefined;
  } catch {
    return undefined;
  }
}

/** Resolve a request target to a file, trying index names for directories. */
async function resolveAsset(
  target: string,
  indexNames: readonly string[]
): Promise<AssetFile | undefined> {
  let stats: AssetStats;
  try {
    stats = await Bun.file(target).stat();
  } catch {
    return undefined;
  }
  if (stats.isFile()) return { path: target, stats };
  if (!stats.isDirectory()) return undefined;
  for (const name of indexNames) {
    const candidate = bunResolvePath(target, name);
    if (!isInside(target, candidate)) continue;
    const file = await fileAt(candidate);
    if (file !== undefined) return file;
  }
  return undefined;
}

/** Best configured encoding from Accept-Encoding, when the header is present. */
function negotiateEncoding(
  request: Request,
  encodings: Record<string, string> | undefined
): string | undefined {
  if (encodings === undefined) return undefined;
  const names = Object.keys(encodings);
  if (names.length === 0) return undefined;
  const accept = request.headers.get("accept-encoding");
  if (accept === null) return undefined;
  return new Negotiator({ headers: { "accept-encoding": accept } }).encoding(
    names
  );
}

/** Swap in the negotiated precompressed variant when it exists on disk. */
async function selectRepresentation(
  root: string,
  file: AssetFile,
  request: Request,
  encodings: Record<string, string> | undefined
): Promise<AssetRepresentation> {
  const encoding = negotiateEncoding(request, encodings);
  if (encoding === undefined || encodings === undefined) return file;
  const suffix = encodings[encoding];
  if (suffix === undefined) return file;
  const variantPath = file.path + suffix;
  if (!isInside(root, variantPath)) return file;
  const variant = await fileAt(variantPath);
  return variant === undefined ? file : { ...variant, encoding };
}

/** Generated validators, representation headers and configured extras. */
function baseHeaders(
  file: AssetRepresentation,
  mimePath: string,
  options: StaticAssetOptions
): Record<string, string> {
  const headers: Record<string, string> = {
    "content-type": lookup(mimePath) || "application/octet-stream",
    "content-length": String(file.stats.size),
    etag: etag(file.stats, { weak: true }),
    "last-modified": file.stats.mtime.toUTCString(),
    "accept-ranges": "bytes",
  };
  if (file.encoding !== undefined) headers["content-encoding"] = file.encoding;
  if (
    options.encodings !== undefined &&
    Object.keys(options.encodings).length > 0
  ) {
    headers["vary"] = "accept-encoding";
  }
  if (options.maxAge !== undefined) {
    const maxAge = Math.max(0, Math.floor(options.maxAge));
    headers["cache-control"] = `public, max-age=${maxAge}`;
  }
  return { ...headers, ...options.headers };
}

/** If-None-Match / If-Modified-Since freshness against the representation. */
function isFresh(request: Request, headers: Record<string, string>): boolean {
  return fresh(
    {
      "if-none-match": request.headers.get("if-none-match") ?? undefined,
      "if-modified-since":
        request.headers.get("if-modified-since") ?? undefined,
    },
    { getHeader: (name) => headers[name.toLowerCase()] }
  );
}

/** 304 carrying the validators and cache headers a 200 would have sent. */
function notModified(
  headers: Record<string, string>,
  options: StaticAssetOptions
): Response {
  const kept: Record<string, string> = { ...options.headers };
  for (const name of ["etag", "last-modified", "cache-control", "vary"]) {
    const value = headers[name];
    if (value !== undefined) kept[name] = value;
  }
  return new Response(null, { status: 304, headers: kept });
}

/** Single byte range, `"unsatisfiable"` for a 416, or undefined to ignore. */
function singleRange(
  header: string,
  size: number
): ByteRange | "unsatisfiable" | undefined {
  const parsed = parseRange(size, header);
  if (parsed.ranges.length === 1) {
    const range = parsed.ranges[0];
    return range === undefined
      ? undefined
      : { start: range.start, end: range.end };
  }
  // Multi-range is ignored (full 200); code bit 2 marks an unsatisfiable range.
  if (parsed.ranges.length === 0 && (parsed.code & 2) !== 0) {
    return "unsatisfiable";
  }
  return undefined;
}

/** Build the 200/206/416 response, honoring HEAD and a single Range. */
function send(
  request: Request,
  file: AssetRepresentation,
  headers: Record<string, string>
): Response {
  const size = file.stats.size;
  const rangeHeader =
    request.method === "GET" ? request.headers.get("range") : null;
  if (rangeHeader !== null) {
    const range = singleRange(rangeHeader, size);
    if (range === "unsatisfiable") {
      return new Response(null, {
        status: 416,
        headers: {
          ...headers,
          "content-range": `bytes */${size}`,
          "content-length": "0",
        },
      });
    }
    if (range !== undefined) {
      const body = Bun.file(file.path).slice(range.start, range.end + 1);
      return new Response(body, {
        status: 206,
        headers: {
          ...headers,
          "content-length": String(range.end - range.start + 1),
          "content-range": `bytes ${range.start}-${range.end}/${size}`,
        },
      });
    }
  }
  const body = request.method === "HEAD" ? null : Bun.file(file.path);
  return new Response(body, { status: 200, headers });
}

/** 404 response, or `undefined` when the caller asked for fallthrough. */
function miss(options: StaticAssetOptions): Response | undefined {
  if (options.fallthrough === true) return undefined;
  return new Response("Not Found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

/**
 * Serve `request` from `options.root`: safe path resolution, directory index
 * lookup, weak ETag/Last-Modified conditionals, negotiated precompressed
 * variants, a single byte range and HEAD support. Returns `undefined` on a
 * miss when `fallthrough` is set, otherwise a 404.
 */
export async function serveAsset(
  request: Request,
  options: StaticAssetOptions
): Promise<Response | undefined> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { allow: "GET, HEAD" },
    });
  }
  const root = bunResolvePath(options.root);
  const target = resolveRequestPath(root, new URL(request.url).pathname);
  const file =
    target === undefined
      ? undefined
      : await resolveAsset(target, options.indexNames ?? DEFAULT_INDEX_NAMES);
  if (file === undefined) return miss(options);
  const representation = await selectRepresentation(
    root,
    file,
    request,
    options.encodings
  );
  const headers = baseHeaders(representation, file.path, options);
  if (isFresh(request, headers)) return notModified(headers, options);
  return send(request, representation, headers);
}
