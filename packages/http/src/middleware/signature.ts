// Shared request-signature primitives: HMAC-SHA256 hex, SHA-256 hex and a
// constant-time string comparison. Used by signed routes, webhooks and the
// maintenance-mode internal bypass so every signature check agrees.

const encoder = new TextEncoder();

/** Lowercase hex of raw bytes. */
export function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = "";
  for (const byte of view) out += byte.toString(16).padStart(2, "0");
  return out;
}

/** HMAC-SHA256(secret, payload) as lowercase hex (Web Crypto, no engine). */
export async function hmacSha256Hex(
  secret: string,
  payload: string
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payload)
  );
  return toHex(signature);
}

/** SHA-256(payload) as lowercase hex (fingerprints, not secrets). */
export async function sha256Hex(payload: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(payload));
  return toHex(digest);
}

/**
 * Compare two strings without an early exit. The loop always walks the longer
 * input, so a mismatch position does not change the work performed; length
 * differences are folded into the accumulator instead of returning early.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let index = 0; index < length; index += 1) {
    const left = a.charCodeAt(index) | 0;
    const right = b.charCodeAt(index) | 0;
    diff |= left ^ right;
  }
  return diff === 0;
}
