// Password hashing — scrypt for legacy `scrypt$...` hashes.

// Documented exception: node:crypto `scrypt` only — no Bun/Web Crypto equivalent.
import { scrypt } from "node:crypto";

import { constantTimeEqual, randomHex } from "../crypto";

const SCRYPT_KEYLEN = 64;

function scryptAsync(
  password: string,
  salt: string,
  keylen: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      keylen,
      (err: Error | null, derived: Buffer): void => {
        if (err) reject(err);
        else resolve(derived);
      }
    );
  });
}

/** Hash a password with scrypt (`scrypt$salt$hash`, hex-encoded). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomHex(16);
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

/**
 * Verify a password against a `hashPassword` hash. Malformed hashes and
 * length mismatches verify as false (never throw); comparison is
 * timing-safe.
 */
export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  const parts = hash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const expectedHex = parts[2];
  if (salt === undefined || salt === "") return false;
  if (expectedHex === undefined || expectedHex === "") return false;
  let expected: Buffer;
  try {
    expected = Buffer.from(expectedHex, "hex");
  } catch {
    return false;
  }
  if (expected.length !== SCRYPT_KEYLEN) return false;
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  if (derived.length !== expected.length) return false;
  return constantTimeEqual(derived, expected);
}
