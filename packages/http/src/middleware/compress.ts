// Response compression middleware. Negotiates Accept-Encoding with
// negotiator, stages `Vary: Accept-Encoding`, and wraps the ctx response
// helpers so string bodies over the threshold are gzip/deflate encoded with
// Bun's sync codecs. Streams/SSE are never touched (only json/text/html are
// wrapped).

import Negotiator from "negotiator";

import { defineMiddleware, type Middleware } from "./define-middleware";
import type { HttpContext } from "../pipeline/context";

export interface CompressOptions {
  /** Minimum body size in bytes (default 1024). */
  threshold?: number;
  /** Compressible content types: exact values or `prefix/` prefixes. */
  types?: string[];
}

type Encoding = "gzip" | "deflate" | "identity";

const DEFAULT_THRESHOLD = 1024;
const DEFAULT_TYPES = [
  "text/",
  "application/json",
  "application/javascript",
  "application/xml",
  "image/svg+xml",
];
const AVAILABLE = ["gzip", "deflate", "identity"] as const;

interface ResolvedCompressOptions {
  threshold: number;
  types: string[];
}

function negotiate(acceptEncoding: string | undefined): Encoding {
  const negotiator = new Negotiator({
    headers: { "accept-encoding": acceptEncoding ?? "" },
  });
  const encoding = negotiator.encoding([...AVAILABLE]);
  return encoding === "gzip" || encoding === "deflate" ? encoding : "identity";
}

function isCompressible(contentType: string, types: string[]): boolean {
  const value = contentType.toLowerCase();
  if (value.startsWith("text/event-stream")) return false;
  return types.some((type) => {
    const candidate = type.toLowerCase();
    if (candidate.endsWith("/")) return value.startsWith(candidate);
    return (
      value === candidate ||
      value.startsWith(`${candidate};`) ||
      value.startsWith(`${candidate},`)
    );
  });
}

function utf8(value: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(value);
  const copy = new Uint8Array(encoded.byteLength);
  copy.set(encoded);
  return copy;
}

function encode(
  bytes: Uint8Array<ArrayBuffer>,
  encoding: Encoding
): Uint8Array<ArrayBuffer> {
  if (encoding === "gzip") return Bun.gzipSync(bytes);
  if (encoding === "deflate") return Bun.deflateSync(bytes);
  return bytes;
}

function respond(
  body: string,
  init: ResponseInit | undefined,
  contentType: string,
  encoding: Encoding,
  options: ResolvedCompressOptions
): Response {
  const headers = new Headers(init?.headers);
  if (!headers.has("content-type")) headers.set("content-type", contentType);
  const type = headers.get("content-type") ?? contentType;
  const bytes = utf8(body);
  if (
    encoding === "identity" ||
    bytes.byteLength < options.threshold ||
    !isCompressible(type, options.types)
  ) {
    return new Response(body, { ...init, headers });
  }
  headers.set("content-encoding", encoding);
  return new Response(encode(bytes, encoding), { ...init, headers });
}

/** Define a response-compression middleware. */
export function compress(options: CompressOptions = {}): Middleware {
  const resolved: ResolvedCompressOptions = {
    threshold: options.threshold ?? DEFAULT_THRESHOLD,
    types: options.types ?? DEFAULT_TYPES,
  };
  return defineMiddleware((ctx, next) => {
    const encoding = negotiate(ctx.headers["accept-encoding"]);
    ctx.header("Vary", "Accept-Encoding");
    if (encoding === "identity") return next();
    const extension: Partial<HttpContext> = {
      json: (data, init) =>
        respond(
          JSON.stringify(data) ?? "",
          init,
          "application/json; charset=utf-8",
          encoding,
          resolved
        ),
      text: (body, init) =>
        respond(body, init, "text/plain; charset=utf-8", encoding, resolved),
      html: (body, init) =>
        respond(body, init, "text/html; charset=utf-8", encoding, resolved),
    };
    return next(extension);
  });
}
