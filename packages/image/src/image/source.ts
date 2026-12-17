// Source normalization (ADR-0143): path, bytes, or Blob into one Uint8Array.
// The byte cap is applied here, before the engine sees anything.

import { ImageError } from "./errors";
import { assertBytes } from "./limits";
import type { ImageLimits, ImageSource } from "./types";

async function sourceBytes(source: ImageSource): Promise<Uint8Array> {
  if (typeof source === "string") {
    const path = source.trim();
    if (path === "") {
      throw new ImageError(
        "IMAGE_INVALID_SOURCE",
        "image path must not be empty"
      );
    }
    try {
      return new Uint8Array(await Bun.file(path).arrayBuffer());
    } catch (cause) {
      throw new ImageError(
        "IMAGE_INVALID_SOURCE",
        `could not read image at "${source}"`,
        { cause }
      );
    }
  }
  if (source instanceof Uint8Array) return source;
  if (source instanceof ArrayBuffer) return new Uint8Array(source);
  if (typeof Blob !== "undefined" && source instanceof Blob) {
    return new Uint8Array(await source.arrayBuffer());
  }
  throw new ImageError(
    "IMAGE_INVALID_SOURCE",
    "image source must be a path, Uint8Array, ArrayBuffer or Blob"
  );
}

/** Normalize a source to bytes and enforce the input byte cap. */
export async function readSource(
  source: ImageSource,
  limits: ImageLimits
): Promise<Uint8Array> {
  const bytes = await sourceBytes(source);
  assertBytes(bytes.byteLength, limits);
  return bytes;
}
