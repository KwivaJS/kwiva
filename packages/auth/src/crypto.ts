// Bun-native crypto helpers shared by @kwiva/auth runtime modules.
//
// `crypto.getRandomValues` replaces `randomBytes`/`randomUUID`; `Bun.CryptoHasher`
// is byte-compatible with the former `createHash`/`createHmac` calls and stays
// synchronous so every public signature is preserved.

/** Random bytes from Web Crypto. */
export function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

/** Random bytes encoded as lowercase hex (`randomBytes(n).toString("hex")`). */
export function randomHex(length: number): string {
  return Buffer.from(randomBytes(length)).toString("hex");
}

/** Random bytes encoded as base64url. */
export function randomBase64Url(length: number): string {
  return Buffer.from(randomBytes(length)).toString("base64url");
}

/** UTF-8 bytes for a string (Web Crypto / compare helpers). */
export function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function digest(
  algorithm: "sha1" | "sha256",
  input: string | Uint8Array,
  key?: string | Uint8Array
): Buffer {
  const hasher =
    key === undefined
      ? new Bun.CryptoHasher(algorithm)
      : new Bun.CryptoHasher(algorithm, key);
  return hasher.update(input).digest();
}

/** SHA-256 digest, lowercase hex. */
export function sha256Hex(input: string | Uint8Array): string {
  return digest("sha256", input).toString("hex");
}

/** SHA-256 digest, base64url. */
export function sha256Base64Url(input: string | Uint8Array): string {
  return digest("sha256", input).toString("base64url");
}

/** HMAC-SHA256 digest, lowercase hex. */
export function hmacSha256Hex(
  input: string | Uint8Array,
  secret: string | Uint8Array
): string {
  return digest("sha256", input, secret).toString("hex");
}

/** HMAC-SHA256 digest, base64url. */
export function hmacSha256Base64Url(
  input: string | Uint8Array,
  secret: string | Uint8Array
): string {
  return digest("sha256", input, secret).toString("base64url");
}

/** HMAC-SHA1 digest bytes (RFC 6238 TOTP). */
export function hmacSha1Bytes(
  input: string | Uint8Array,
  secret: string | Uint8Array
): Uint8Array {
  return digest("sha1", input, secret);
}

/**
 * Constant-time byte comparison. The length check mirrors `timingSafeEqual`,
 * which also rejects unequal lengths before comparing.
 */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

/** Constant-time comparison of two UTF-8 strings. */
export function constantTimeEqualText(a: string, b: string): boolean {
  return constantTimeEqual(utf8Bytes(a), utf8Bytes(b));
}
