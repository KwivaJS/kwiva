// Input limits and decompression-bomb guards (ADR-0143). The engine is given
// the pixel cap too, but these checks fail fast with a Kwiva error before any
// decode work happens.

import { ImageError } from "./errors";
import type { ImageLimits, ImageMetadata } from "./types";

/** Defaults: 20 MiB encoded input, 40 megapixels decoded/output. */
export const DEFAULT_IMAGE_LIMITS: ImageLimits = Object.freeze({
  maxBytes: 20 * 1024 * 1024,
  maxPixels: 40_000_000,
});

function positiveInteger(value: number, field: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      `image limit ${field} must be a positive integer`
    );
  }
  return value;
}

/** Fill defaults and validate a partial limits override. */
export function resolveLimits(
  overrides: Partial<ImageLimits> = {}
): ImageLimits {
  return {
    maxBytes: positiveInteger(
      overrides.maxBytes ?? DEFAULT_IMAGE_LIMITS.maxBytes,
      "maxBytes"
    ),
    maxPixels: positiveInteger(
      overrides.maxPixels ?? DEFAULT_IMAGE_LIMITS.maxPixels,
      "maxPixels"
    ),
  };
}

/** Reject an encoded input larger than the byte cap. */
export function assertBytes(bytes: number, limits: ImageLimits): void {
  if (bytes > limits.maxBytes) {
    throw new ImageError(
      "IMAGE_TOO_LARGE",
      `image input is ${bytes} bytes; the limit is ${limits.maxBytes}`,
      { fields: { bytes, maxBytes: limits.maxBytes } }
    );
  }
}

/** Reject dimensions whose pixel count exceeds the cap. */
export function assertPixels(
  size: Pick<ImageMetadata, "width" | "height">,
  limits: ImageLimits
): void {
  const pixels = size.width * size.height;
  if (!Number.isFinite(pixels) || size.width <= 0 || size.height <= 0) {
    throw new ImageError(
      "IMAGE_FAILED",
      `image engine reported invalid dimensions ${size.width}x${size.height}`
    );
  }
  if (pixels > limits.maxPixels) {
    throw new ImageError(
      "IMAGE_TOO_MANY_PIXELS",
      `image is ${pixels} pixels; the limit is ${limits.maxPixels}`,
      { fields: { pixels, maxPixels: limits.maxPixels } }
    );
  }
}
