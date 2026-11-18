// Job payload encryption — AES-256-GCM at rest (R2b Wave 2, node:crypto).
//
// Queue records hold the job reference (memory engine), so encryption matters
// for store-backed engines and dumps. Dispatch wraps the *validated* input in
// an envelope; execution unwraps it before re-validation. The cipher is a
// process-level seam (`setJobCipher`) because `dispatch`/workers have no boot
// context — wire it in the app bootstrap when `encrypted` jobs are used.

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const ENVELOPE_KEY = "__kwivaEncrypted";
const VERSION = "v1";

/** Encrypt/decrypt opaque job input. */
export interface JobCipher {
  encrypt(value: unknown): string;
  decrypt(payload: string): unknown;
}

function keyBytes(key: string | Uint8Array): Buffer {
  if (typeof key === "string") {
    if (key === "") throw new Error("job cipher: key must be non-empty");
    return createHash("sha256").update(key, "utf8").digest();
  }
  if (key.length !== 32) {
    throw new Error("job cipher: Uint8Array key must be 32 bytes");
  }
  return Buffer.from(key);
}

/** Create an AES-256-GCM cipher (string keys are SHA-256 derived). */
export function createJobCipher(key: string | Uint8Array): JobCipher {
  const secret = keyBytes(key);
  return {
    encrypt(value: unknown): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", secret, iv);
      const plaintext = Buffer.from(JSON.stringify(value), "utf8");
      const encrypted = Buffer.concat([
        cipher.update(plaintext),
        cipher.final(),
      ]);
      const tag = cipher.getAuthTag();
      return `${VERSION}.${Buffer.concat([iv, tag, encrypted]).toString(
        "base64url"
      )}`;
    },
    decrypt(payload: string): unknown {
      const prefix = `${VERSION}.`;
      if (!payload.startsWith(prefix)) {
        throw new Error("job cipher: unsupported payload version");
      }
      const raw = Buffer.from(payload.slice(prefix.length), "base64url");
      if (raw.length <= 28) throw new Error("job cipher: payload too short");
      const iv = raw.subarray(0, 12);
      const tag = raw.subarray(12, 28);
      const body = raw.subarray(28);
      const decipher = createDecipheriv("aes-256-gcm", secret, iv);
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([
        decipher.update(body),
        decipher.final(),
      ]).toString("utf8");
      return JSON.parse(plaintext) as unknown;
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
