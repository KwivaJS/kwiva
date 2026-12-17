// Stored response entries and their replay as HTTP responses.
//
// A cached response keeps the status line, every header pair and the raw body
// bytes (base64 so any store codec round-trips it). Replay re-synthesizes the
// cache headers, adds a weak ETag and answers `If-None-Match` with a 304.

import { etag as entityTag } from "etag";
import { fresh } from "fresh";

import { cacheControlFor, varyFor, type ResolvedCacheRule } from "./options";

/** The envelope persisted in the cache store. */
export interface StoredResponse {
  /** Envelope version (older entries are ignored, never mis-read). */
  v: 1;
  status: number;
  statusText: string;
  headers: Array<[string, string]>;
  /** Base64 of the raw body bytes. */
  body: string;
  etag: string;
  storedAt: number;
  /** Epoch ms after which the entry is stale (still serveable under SWR). */
  freshUntil: number;
}

/** Validate a value read back from the store. */
export function isStoredResponse(value: unknown): value is StoredResponse {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    record["v"] === 1 &&
    typeof record["status"] === "number" &&
    typeof record["body"] === "string" &&
    typeof record["etag"] === "string" &&
    typeof record["freshUntil"] === "number" &&
    Array.isArray(record["headers"])
  );
}

function encodeBody(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function decodeBody(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** Weak ETag of a body (the `etag` engine, sealed to @kwivajs/http). */
export function weakEtag(body: Uint8Array | string): string {
  return entityTag(body, { weak: true });
}

/** Read a response into its stored envelope, stamped with `freshUntil`. */
export async function toStoredResponse(
  response: Response,
  freshUntil: number
): Promise<StoredResponse> {
  const bytes = new Uint8Array(await response.arrayBuffer());
  const headers: Array<[string, string]> = [];
  response.headers.forEach((value, name) => headers.push([name, value]));
  return {
    v: 1,
    status: response.status,
    statusText: response.statusText,
    headers,
    body: encodeBody(bytes),
    etag: response.headers.get("etag") ?? weakEtag(bytes),
    storedAt: Date.now(),
    freshUntil,
  };
}

/** First stored value for a header name (case-insensitive). */
function storedHeader(entry: StoredResponse, name: string): string | undefined {
  const lower = name.toLowerCase();
  for (const [key, value] of entry.headers) {
    if (key.toLowerCase() === lower) return value;
  }
  return undefined;
}

/** Every stored value for a header name (case-insensitive). */
function storedValues(entry: StoredResponse, name: string): string[] {
  const lower = name.toLowerCase();
  const out: string[] = [];
  for (const [key, value] of entry.headers) {
    if (key.toLowerCase() === lower) out.push(value);
  }
  return out;
}

/** Headers replayed for a cached entry, with the cache contract applied. */
function replayHeaders(
  entry: StoredResponse,
  rule: ResolvedCacheRule
): Headers {
  const headers = new Headers();
  for (const [name, value] of entry.headers) {
    // Re-synthesized below; a stale origin value would contradict the rule.
    if (name.toLowerCase() === "cache-control") continue;
    if (name.toLowerCase() === "vary") continue;
    headers.append(name, value);
  }
  headers.set("etag", entry.etag);
  if (rule.sendCacheControl) {
    headers.set("cache-control", cacheControlFor(rule));
  }
  headers.set("vary", varyFor(storedValues(entry, "vary"), rule).join(", "));
  if (rule.cacheStatusHeader !== false) {
    headers.set(rule.cacheStatusHeader, "HIT");
  }
  return headers;
}

/** Age of the entry in whole seconds. */
function ageOf(entry: StoredResponse): number {
  return Math.max(0, Math.floor((Date.now() - entry.storedAt) / 1000));
}

/**
 * Whether the client's copy is still valid (`If-None-Match` /
 * `If-Modified-Since`, via the `fresh` engine).
 */
export function isNotModified(request: Request, headers: Headers): boolean {
  return fresh(
    {
      "if-none-match": request.headers.get("if-none-match") ?? undefined,
      "if-modified-since":
        request.headers.get("if-modified-since") ?? undefined,
    },
    { getHeader: (name) => headers.get(name) ?? undefined }
  );
}

/** 304 carrying the validators and the cache contract, never a body. */
function notModified(
  entry: StoredResponse,
  rule: ResolvedCacheRule,
  cacheStatus: "HIT" | "MISS"
): Response {
  const headers = replayHeaders(entry, rule);
  if (rule.cacheStatusHeader !== false) {
    headers.set(rule.cacheStatusHeader, cacheStatus);
  }
  return new Response(null, { status: 304, headers });
}

/**
 * Replay a stored entry as the response for `request`.
 * `cacheStatus` only changes the `X-Cache` value (`HIT` / `STALE`).
 */
export function responseFromStored(
  entry: StoredResponse,
  rule: ResolvedCacheRule,
  request: Request,
  cacheStatus: "HIT" | "STALE"
): Response {
  const headers = replayHeaders(entry, rule);
  if (rule.cacheStatusHeader !== false) {
    headers.set(rule.cacheStatusHeader, cacheStatus);
  }
  headers.set("age", String(ageOf(entry)));
  if (isNotModified(request, headers)) return notModified(entry, rule, "HIT");
  if (request.method === "HEAD") {
    return new Response(null, {
      status: entry.status,
      statusText: entry.statusText,
      headers,
    });
  }
  return new Response(decodeBody(entry.body), {
    status: entry.status,
    statusText: entry.statusText,
    headers,
  });
}

/** The freshly produced entry as a plain response (the MISS path). */
export function responseFromEntry(
  entry: StoredResponse,
  rule: ResolvedCacheRule,
  request: Request
): Response {
  const headers = new Headers();
  for (const [name, value] of entry.headers) headers.append(name, value);
  headers.set("etag", entry.etag);
  if (rule.sendCacheControl) {
    headers.set("cache-control", cacheControlFor(rule));
  }
  headers.set("vary", varyFor(storedValues(entry, "vary"), rule).join(", "));
  if (rule.cacheStatusHeader !== false) {
    headers.set(rule.cacheStatusHeader, "MISS");
  }
  // A conditional request can already match the just-produced validator.
  if (isNotModified(request, headers)) return notModified(entry, rule, "MISS");
  return new Response(decodeBody(entry.body), {
    status: entry.status,
    statusText: entry.statusText,
    headers,
  });
}

/** Whether an entry may be persisted (success-ish status, no session cookie). */
export function isCacheableEntry(entry: StoredResponse): boolean {
  if (
    entry.status !== 200 &&
    entry.status !== 203 &&
    entry.status !== 301 &&
    entry.status !== 308
  ) {
    return false;
  }
  // Session-bearing responses are never cached (docs 11-server.md#caching).
  return storedHeader(entry, "set-cookie") === undefined;
}
