// Job payload encryption — AES-256-GCM at rest.
//
// Queue records hold the job reference (memory engine), so encryption matters
// for store-backed engines and dumps. Dispatch wraps the *validated* input in
// an envelope; execution unwraps it before re-validation. The cipher is a
// process-level seam (`setJobCipher`) because `dispatch`/workers have no boot
// context — wire it in the app bootstrap when `encrypted` jobs are used.
//
// The public `JobCipher` API is synchronous, so the AES-GCM primitive lives in
// `./aes-gcm`; IVs come from Web Crypto (`crypto.getRandomValues`). The wire
// format is unchanged: `v1.<base64url(iv || tag || ciphertext)>`.

import { aesGcmDecrypt, aesGcmEncrypt } from "./aes-gcm";

const ENVELOPE_KEY = "__kwivaEncrypted";
const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Encrypt/decrypt opaque job input. */
export interface JobCipher {
  encrypt(value: unknown): string;
  decrypt(payload: string): unknown;
}

function keyBytes(key: string | Uint8Array): Uint8Array {
  if (typeof key === "string") {
    if (key === "") throw new Error("job cipher: key must be non-empty");
    return new Bun.CryptoHasher("sha256").update(key).digest();
  }
  if (key.length !== 32) {
    throw new Error("job cipher: Uint8Array key must be 32 bytes");
  }
  return key;
}

interface PayloadParts {
  readonly iv: Uint8Array;
  readonly tag: Uint8Array;
  readonly body: Uint8Array;
}

function decodePayload(payload: string): PayloadParts {
  const prefix = `${VERSION}.`;
  if (!payload.startsWith(prefix)) {
    throw new Error("job cipher: unsupported payload version");
  }
  const raw = Buffer.from(payload.slice(prefix.length), "base64url");
  if (raw.length <= IV_BYTES + TAG_BYTES) {
    throw new Error("job cipher: payload too short");
  }
  return {
    iv: raw.subarray(0, IV_BYTES),
    tag: raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES),
    body: raw.subarray(IV_BYTES + TAG_BYTES),
  };
}

/** Create an AES-256-GCM cipher (string keys are SHA-256 derived). */
export function createJobCipher(key: string | Uint8Array): JobCipher {
  const secret = keyBytes(key);
  return {
    encrypt(value: unknown): string {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const plaintext = Buffer.from(JSON.stringify(value), "utf8");
      const { ciphertext, tag } = aesGcmEncrypt(secret, iv, plaintext);
      const packed = Buffer.concat([
        Buffer.from(iv),
        Buffer.from(tag),
        Buffer.from(ciphertext),
      ]);
      return `${VERSION}.${packed.toString("base64url")}`;
    },
    decrypt(payload: string): unknown {
      const { iv, tag, body } = decodePayload(payload);
      const plaintext = aesGcmDecrypt(secret, iv, tag, body);
      return JSON.parse(Buffer.from(plaintext).toString("utf8")) as unknown;
    },
  };
}

let cipher: JobCipher | undefined;

/** Install the process-wide cipher (bootstrap/tests). */
export function setJobCipher(next: JobCipher | undefined): void {
  cipher = next;
}

/** Current cipher (undefined when encryption is off). */
export function getJobCipher(): JobCipher | undefined {
  return cipher;
}

/** Build the at-rest envelope for a validated input. */
export function encryptJobInput(value: unknown, cipher: JobCipher): unknown {
  return { [ENVELOPE_KEY]: cipher.encrypt(value) };
}

/** True for an encrypted-input envelope. */
export function isEncryptedJobInput(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Record<string, unknown>)[ENVELOPE_KEY] === "string"
  );
}

/** Unwrap an encrypted input; non-envelopes pass through untouched. */
export function decryptJobInput(value: unknown): unknown {
  if (!isEncryptedJobInput(value)) return value;
  const payload = (value as Record<string, string>)[ENVELOPE_KEY] ?? "";
  const active = cipher;
  if (active === undefined) {
    throw new Error(
      "job cipher: encrypted input found but no cipher is configured"
    );
  }
  return active.decrypt(payload);
}
