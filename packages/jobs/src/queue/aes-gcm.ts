// Synchronous AES-256-GCM for job payloads. Bun's Web Crypto AES is async,
// while `JobCipher`'s public API is synchronous, so this small implementation
// keeps the wire format byte-identical to the former node:crypto version:
// `v1.<base64url(12-byte iv || 16-byte tag || ciphertext)>`.

/** Multiply two GF(2^8) elements (AES polynomial 0x11b). */
function mul8(a: number, b: number): number {
  let left = a;
  let right = b;
  let result = 0;
  for (let bit = 0; bit < 8; bit += 1) {
    if ((right & 1) !== 0) result ^= left;
    const high = (left & 0x80) !== 0;
    left = (left << 1) & 0xff;
    if (high) left ^= 0x1b;
    right >>= 1;
  }
  return result;
}

/** Exponentiation in GF(2^8), used for the AES S-box inverse. */
function pow8(value: number, exponent: number): number {
  let result = 1;
  let base = value;
  let power = exponent;
  while (power > 0) {
    if ((power & 1) !== 0) result = mul8(result, base);
    base = mul8(base, base);
    power >>= 1;
  }
  return result;
}

function buildSBox(): Uint8Array {
  const box = new Uint8Array(256);
  for (let value = 0; value < 256; value += 1) {
    const inverse = value === 0 ? 0 : pow8(value, 254);
    let substituted = inverse;
    let rotated = inverse;
    for (let step = 1; step < 5; step += 1) {
      rotated = ((rotated << 1) | (rotated >>> 7)) & 0xff;
      substituted ^= rotated;
    }
    box[value] = substituted ^ 0x63;
  }
  return box;
}

const SBOX = buildSBox();
const RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40];

function subWord(word: number): number {
  let result = 0;
  for (let shift = 24; shift >= 0; shift -= 8) {
    const byte = SBOX[(word >>> shift) & 0xff] ?? 0;
    result = (result << 8) | byte;
  }
  return result >>> 0;
}

/** AES-256 key schedule: 15 round keys of four bytes. */
function expandKey(key: Uint8Array): Uint32Array {
  const words = new Uint32Array(60);
  for (let index = 0; index < 8; index += 1) {
    words[index] =
      ((key[index * 4] ?? 0) << 24) |
      ((key[index * 4 + 1] ?? 0) << 16) |
      ((key[index * 4 + 2] ?? 0) << 8) |
      (key[index * 4 + 3] ?? 0);
  }
  for (let index = 8; index < 60; index += 1) {
    let temp = words[index - 1] ?? 0;
    if (index % 8 === 0) {
      const rotated = ((temp << 8) | (temp >>> 24)) >>> 0;
      temp = (subWord(rotated) ^ ((RCON[index / 8 - 1] ?? 0) << 24)) >>> 0;
    } else if (index % 8 === 4) {
      temp = subWord(temp);
    }
    words[index] = ((words[index - 8] ?? 0) ^ temp) >>> 0;
  }
  return words;
}

function addRoundKey(
  state: Uint8Array,
  words: Uint32Array,
  round: number
): void {
  for (let column = 0; column < 4; column += 1) {
    const word = words[round * 4 + column] ?? 0;
    for (let row = 0; row < 4; row += 1) {
      const index = row + column * 4;
      state[index] = (state[index] ?? 0) ^ ((word >>> (24 - row * 8)) & 0xff);
    }
  }
}

function shiftRows(state: Uint8Array): void {
  const copy = new Uint8Array(state);
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      state[row + column * 4] = copy[row + ((column + row) % 4) * 4] ?? 0;
    }
  }
}

function mixColumns(state: Uint8Array): void {
  for (let column = 0; column < 4; column += 1) {
    const index = column * 4;
    const a0 = state[index] ?? 0;
    const a1 = state[index + 1] ?? 0;
    const a2 = state[index + 2] ?? 0;
    const a3 = state[index + 3] ?? 0;
    const twice = (value: number): number =>
      ((value << 1) ^ ((value & 0x80) !== 0 ? 0x1b : 0)) & 0xff;
    state[index] = twice(a0) ^ (twice(a1) ^ a1) ^ a2 ^ a3;
    state[index + 1] = a0 ^ twice(a1) ^ (twice(a2) ^ a2) ^ a3;
    state[index + 2] = a0 ^ a1 ^ twice(a2) ^ (twice(a3) ^ a3);
    state[index + 3] = twice(a0) ^ a0 ^ a1 ^ a2 ^ twice(a3);
  }
}

function encryptBlock(block: Uint8Array, words: Uint32Array): Uint8Array {
  const state = new Uint8Array(block);
  addRoundKey(state, words, 0);
  for (let round = 1; round < 14; round += 1) {
    for (let index = 0; index < 16; index += 1) {
      state[index] = SBOX[state[index] ?? 0] ?? 0;
    }
    shiftRows(state);
    mixColumns(state);
    addRoundKey(state, words, round);
  }
  for (let index = 0; index < 16; index += 1) {
    state[index] = SBOX[state[index] ?? 0] ?? 0;
  }
  shiftRows(state);
  addRoundKey(state, words, 14);
  return state;
}

/** Multiply two GHASH field elements (GF(2^128), reversed bit order). */
function gfMultiply(x: Uint8Array, y: Uint8Array): Uint8Array {
  const result = new Uint8Array(16);
  const value = new Uint8Array(y);
  for (let bit = 0; bit < 128; bit += 1) {
    if (((x[bit >> 3] ?? 0) & (0x80 >> (bit & 7))) !== 0) {
      for (let index = 0; index < 16; index += 1) {
        result[index] = (result[index] ?? 0) ^ (value[index] ?? 0);
      }
    }
    const low = (value[15] ?? 0) & 1;
    for (let index = 15; index > 0; index -= 1) {
      value[index] =
        ((value[index] ?? 0) >> 1) | ((value[index - 1] ?? 0) << 7);
    }
    value[0] = (value[0] ?? 0) >> 1;
    if (low !== 0) value[0] = (value[0] ?? 0) ^ 0xe1;
  }
  return result;
}

function ghash(h: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  let accumulator: Uint8Array = new Uint8Array(16);
  for (let offset = 0; offset < ciphertext.length; offset += 16) {
    const block = new Uint8Array(16);
    block.set(ciphertext.subarray(offset, offset + 16));
    for (let index = 0; index < 16; index += 1) {
      accumulator[index] = (accumulator[index] ?? 0) ^ (block[index] ?? 0);
    }
    accumulator = gfMultiply(accumulator, h);
  }
  const lengths = new Uint8Array(16);
  let bits = BigInt(ciphertext.length) * 8n;
  for (let index = 15; index >= 8; index -= 1) {
    lengths[index] = Number(bits & 0xffn);
    bits >>= 8n;
  }
  for (let index = 0; index < 16; index += 1) {
    accumulator[index] = (accumulator[index] ?? 0) ^ (lengths[index] ?? 0);
  }
  return gfMultiply(accumulator, h);
}

function counterBlock(iv: Uint8Array, counter: number): Uint8Array {
  const block = new Uint8Array(16);
  block.set(iv);
  let value = counter;
  for (let index = 15; index >= 12; index -= 1) {
    block[index] = value & 0xff;
    value >>>= 8;
  }
  return block;
}

/** AES-CTR with the GCM counter sequence (first block uses counter 2). */
function ctrCrypt(
  words: Uint32Array,
  iv: Uint8Array,
  input: Uint8Array
): Uint8Array {
  const output = new Uint8Array(input.length);
  let counter = 2;
  for (let offset = 0; offset < input.length; offset += 16) {
    const stream = encryptBlock(counterBlock(iv, counter), words);
    for (
      let index = 0;
      index < 16 && offset + index < input.length;
      index += 1
    ) {
      output[offset + index] =
        (input[offset + index] ?? 0) ^ (stream[index] ?? 0);
    }
    counter += 1;
  }
  return output;
}

/** Constant-time comparison of the 16-byte authentication tag. */
export function tagsEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

/** Encrypt with AES-256-GCM; returns ciphertext plus a 16-byte tag. */
export function aesGcmEncrypt(
  key: Uint8Array,
  iv: Uint8Array,
  plaintext: Uint8Array
): { readonly ciphertext: Uint8Array; readonly tag: Uint8Array } {
  const words = expandKey(key);
  const ciphertext = ctrCrypt(words, iv, plaintext);
  const hashKey = encryptBlock(new Uint8Array(16), words);
  const first = counterBlock(iv, 1);
  const tagMask = encryptBlock(first, words);
  const hashed = ghash(hashKey, ciphertext);
  const tag = new Uint8Array(16);
  for (let index = 0; index < 16; index += 1) {
    tag[index] = (hashed[index] ?? 0) ^ (tagMask[index] ?? 0);
  }
  return { ciphertext, tag };
}

/** Decrypt and authenticate; throws when the tag does not match. */
export function aesGcmDecrypt(
  key: Uint8Array,
  iv: Uint8Array,
  tag: Uint8Array,
  ciphertext: Uint8Array
): Uint8Array {
  const words = expandKey(key);
  const hashKey = encryptBlock(new Uint8Array(16), words);
  const tagMask = encryptBlock(counterBlock(iv, 1), words);
  const hashed = ghash(hashKey, ciphertext);
  const expected = new Uint8Array(16);
  for (let index = 0; index < 16; index += 1) {
    expected[index] = (hashed[index] ?? 0) ^ (tagMask[index] ?? 0);
  }
  if (!tagsEqual(expected, tag)) {
    throw new Error("job cipher: authentication failed");
  }
  return ctrCrypt(words, iv, ciphertext);
}
