// Chunked cookies for values above the browser's ~4 KB per-cookie limit.
// `name.0`, `name.1`, … carry base64url pieces and the main `name` cookie
// carries a `kwiva-chunked:<count>` marker. Base64url keeps every chunk a
// valid cookie-octet sequence, so a chunk boundary never splits a character
// or an escape sequence and each chunk survives cookie parsing untouched.
//
// All writers take the request cookie record (`ctx.cookies`) plus a sink for
// staged `Set-Cookie` header values: `ctx.header` bound to "Set-Cookie", or a
// plain `string[]` collected by a test/caller.

/** Cookie record (`ctx.cookies`): name → value. */
export type CookieRecord = Record<string, string | undefined>;

/** Where staged `Set-Cookie` header values go. */
export type SetCookieSink = ((header: string) => void) | string[];

export interface ChunkedCookieOptions {
  /** Max characters per cookie value (default 3800, under the 4096 cap). */
  maxSize?: number;
  /** Cookie path (default `/`). */
  path?: string;
  domain?: string;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: "Strict" | "Lax" | "None";
  maxAge?: number;
  expires?: Date;
}

const DEFAULT_MAX_SIZE = 3800;
const MARKER = "kwiva-chunked:";
const MARKER_SHAPE = /^kwiva-chunked:\d+$/;
const CHUNK_INDEX = /^\d+$/;
const EPOCH = new Date(0);

function emit(sink: SetCookieSink, header: string): void {
  if (typeof sink === "function") sink(header);
  else sink.push(header);
}

function attributesOf(options: ChunkedCookieOptions, expired = false): string {
  const parts: string[] = [`Path=${options.path ?? "/"}`];
  if (options.domain !== undefined) parts.push(`Domain=${options.domain}`);
  if (expired) {
    parts.push("Max-Age=0", `Expires=${EPOCH.toUTCString()}`);
  } else {
    if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
    if (options.expires !== undefined)
      parts.push(`Expires=${options.expires.toUTCString()}`);
  }
  if (options.secure === true) parts.push("Secure");
  if (options.httpOnly === true) parts.push("HttpOnly");
  if (options.sameSite !== undefined)
    parts.push(`SameSite=${options.sameSite}`);
  return parts.map((part) => `; ${part}`).join("");
}

function toBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Chunk keys (`name.<n>`) currently present in the cookie record. */
function chunkKeysOf(cookies: CookieRecord, name: string): string[] {
  const prefix = `${name}.`;
  const keys: string[] = [];
  for (const key of Object.keys(cookies)) {
    if (key.startsWith(prefix) && CHUNK_INDEX.test(key.slice(prefix.length)))
      keys.push(key);
  }
  return keys;
}

/** Expire every existing chunk of `name` and drop it from the record. */
function clearChunks(
  cookies: CookieRecord,
  sink: SetCookieSink,
  name: string,
  expiredAttributes: string
): void {
  for (const key of chunkKeysOf(cookies, name)) {
    emit(sink, `${key}=${expiredAttributes}`);
    delete cookies[key];
  }
}

/**
 * Set `name` to `value`, chunking it when the base64url form exceeds
 * `maxSize`. Stale chunks from a previous, longer value are expired first.
 */
export function setChunkedCookie(
  cookies: CookieRecord,
  sink: SetCookieSink,
  name: string,
  value: string,
  options: ChunkedCookieOptions = {}
): void {
  if (name === "") throw new TypeError("cookie name must not be empty");
  const maxSize = options.maxSize ?? DEFAULT_MAX_SIZE;
  if (!Number.isInteger(maxSize) || maxSize < 1)
    throw new RangeError("maxSize must be a positive integer");
  const attributes = attributesOf(options);
  clearChunks(cookies, sink, name, attributesOf(options, true));
  const encoded = toBase64Url(value);
  if (encoded.length <= maxSize) {
    cookies[name] = value;
    emit(sink, `${name}=${encoded}${attributes}`);
    return;
  }
  let count = 0;
  for (let offset = 0; offset < encoded.length; offset += maxSize) {
    const chunk = encoded.slice(offset, offset + maxSize);
    cookies[`${name}.${count}`] = chunk;
    emit(sink, `${name}.${count}=${chunk}${attributes}`);
    count += 1;
  }
  const marker = `${MARKER}${count}`;
  cookies[name] = marker;
  emit(sink, `${name}=${marker}${attributes}`);
}

/**
 * Read `name` back: a plain cookie is returned as-is; a marker reassembles
 * and decodes its chunks. Undefined when the value or a chunk is missing.
 */
export function getChunkedCookie(
  cookies: CookieRecord,
  name: string
): string | undefined {
  const main = cookies[name];
  if (main === undefined) return undefined;
  if (!MARKER_SHAPE.test(main)) return main;
  const count = Number.parseInt(main.slice(MARKER.length), 10);
  // A marker cannot point at more chunks than the record holds: bounds work
  // on hostile cookie input.
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > Object.keys(cookies).length
  )
    return undefined;
  let encoded = "";
  for (let index = 0; index < count; index += 1) {
    const chunk = cookies[`${name}.${index}`];
    if (chunk === undefined) return undefined;
    encoded += chunk;
  }
  try {
    return fromBase64Url(encoded);
  } catch {
    return undefined;
  }
}

/** Expire `name` and every chunk of it, and clear them from the record. */
export function deleteChunkedCookie(
  cookies: CookieRecord,
  sink: SetCookieSink,
  name: string,
  options: ChunkedCookieOptions = {}
): void {
  const expired = attributesOf(options, true);
  clearChunks(cookies, sink, name, expired);
  emit(sink, `${name}=${expired}`);
  delete cookies[name];
}
