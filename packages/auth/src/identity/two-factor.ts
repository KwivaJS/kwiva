// TOTP two-factor + recovery codes (M5, node:crypto — RFC 6238/4226).
//
// Secrets are base32 (authenticator-app standard, 160-bit default). Codes are
// verified with a ±1 step window to tolerate clock drift. Recovery codes are
// shown once, stored as SHA-256 hashes, and consumed individually.

import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const DEFAULT_STEP = 30;
const DEFAULT_DIGITS = 6;

/** Encode bytes as RFC 4648 base32 (no padding — authenticator style). */
export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** Decode a base32 secret (case-insensitive, ignores spaces/padding). */
export function base32Decode(input: string): Buffer {
  const clean = input.replace(/[\s=]/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) {
      throw new TypeError(`invalid base32 character ${JSON.stringify(char)}`);
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return Buffer.from(out);
}

/** Generate a base32 TOTP secret (default 20 bytes = 160 bits). */
export function generateTotpSecret(bytes = 20): string {
  return base32Encode(randomBytes(bytes));
}

export interface TotpOptions {
  /** Code digits (default 6). */
  readonly digits?: number;
  /** Step in seconds (default 30). */
  readonly stepSeconds?: number;
}

function counterBuffer(at: number, stepSeconds: number): Buffer {
  const counter = Math.floor(at / 1_000 / stepSeconds);
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  return buffer;
}

/** Current TOTP code for `secret` at `at` (epoch ms). */
export function totpCode(
  secret: string,
  options: TotpOptions & { readonly at?: number } = {}
): string {
  const digits = options.digits ?? DEFAULT_DIGITS;
  const step = options.stepSeconds ?? DEFAULT_STEP;
  const at = options.at ?? Date.now();
  const digest = createHmac("sha1", base32Decode(secret))
    .update(counterBuffer(at, step))
    .digest();
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
  const binary =
    ((digest[offset] ?? 0) & 0x7f) * 2 ** 24 +
    ((digest[offset + 1] ?? 0) & 0xff) * 2 ** 16 +
    ((digest[offset + 2] ?? 0) & 0xff) * 2 ** 8 +
    ((digest[offset + 3] ?? 0) & 0xff);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

export interface VerifyTotpOptions extends TotpOptions {
  /** Clock (epoch ms; default `Date.now()`). */
  readonly at?: number;
  /** Accepted steps either side (default 1). */
  readonly window?: number;
}

function equalCodes(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Verify a TOTP code, allowing ±`window` steps of clock drift. */
export function verifyTotp(
  secret: string,
  code: string,
  options: VerifyTotpOptions = {}
): boolean {
  if (!/^\d+$/.test(code)) return false;
  const at = options.at ?? Date.now();
  const step = (options.stepSeconds ?? DEFAULT_STEP) * 1_000;
  const window = options.window ?? 1;
  for (let offset = -window; offset <= window; offset += 1) {
    const candidate = totpCode(secret, {
      at: at + offset * step,
      ...(options.digits !== undefined ? { digits: options.digits } : {}),
      ...(options.stepSeconds !== undefined
        ? { stepSeconds: options.stepSeconds }
        : {}),
    });
    if (equalCodes(candidate, code)) return true;
  }
  return false;
}

export interface TotpUriOptions extends TotpOptions {
  readonly secret: string;
  readonly issuer: string;
  readonly account: string;
}

/** `otpauth://totp/...` URI for authenticator apps (QR payload). */
export function totpUri(options: TotpUriOptions): string {
  const label = encodeURIComponent(`${options.issuer}:${options.account}`);
  const params = new URLSearchParams({
    secret: options.secret,
    issuer: options.issuer,
    algorithm: "SHA1",
    digits: String(options.digits ?? DEFAULT_DIGITS),
    period: String(options.stepSeconds ?? DEFAULT_STEP),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/** Generate one-time recovery codes (`xxxxx-xxxxx`). */
export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const hex = randomBytes(5).toString("hex");
    codes.push(`${hex.slice(0, 5)}-${hex.slice(5)}`);
  }
  return codes;
}

/** SHA-256 hex hash of a recovery code (store these, never the codes). */
export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(code.trim().toLowerCase()).digest("hex");
}

/** Hash a fresh batch for storage. */
export function hashRecoveryCodes(codes: ReadonlyArray<string>): string[] {
  return codes.map(hashRecoveryCode);
}

export interface RecoveryConsumeResult {
  /** True when the code matched (and was removed). */
  readonly ok: boolean;
  /** Remaining hashes (one entry removed on success). */
  readonly remaining: string[];
}

/**
 * Consume one recovery code against stored hashes. Comparison scans the whole
 * list (timing-safe per entry) so position does not leak.
 */
export function consumeRecoveryCode(
  code: string,
  hashes: ReadonlyArray<string>
): RecoveryConsumeResult {
  const wanted = Buffer.from(hashRecoveryCode(code), "utf8");
  let matched = -1;
  for (let index = 0; index < hashes.length; index += 1) {
    const candidate = Buffer.from(hashes[index] ?? "", "utf8");
    const same =
      candidate.length === wanted.length && timingSafeEqual(candidate, wanted);
    if (same) matched = index;
  }
  if (matched === -1) return { ok: false, remaining: [...hashes] };
  return {
    ok: true,
    remaining: hashes.filter((_value, index) => index !== matched),
  };
}
