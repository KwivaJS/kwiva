// Format helpers shared by the facade, the conversion registry and the engine.

import { ImageError } from "./errors";
import {
  IMAGE_FORMATS,
  IMAGE_POSITIONS,
  type ImageFormat,
  type ImagePosition,
} from "./types";

/** Normalize an engine format name to the Kwiva output set. */
export function normalizeFormat(format: string): ImageFormat | undefined {
  switch (format.toLowerCase()) {
    case "jpg":
    case "jpeg":
      return "jpeg";
    case "png":
      return "png";
    case "webp":
      return "webp";
    case "gif":
      return "gif";
    case "avif":
    case "heif":
      return "avif";
    case "tiff":
    case "tif":
      return "tiff";
    default:
      return undefined;
  }
}

/** Fail closed on an input the facade cannot re-encode. */
export function assertSupportedInput(format: string): ImageFormat {
  const normalized = normalizeFormat(format);
  if (normalized === undefined) {
    throw new ImageError(
      "IMAGE_UNSUPPORTED_FORMAT",
      `unsupported image input format "${format}"`
    );
  }
  return normalized;
}

/** Assert a caller-supplied output format. */
export function assertFormat(format: ImageFormat): void {
  if (!(IMAGE_FORMATS as readonly string[]).includes(format)) {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      `unsupported image output format "${String(format)}"; expected one of ${IMAGE_FORMATS.join(", ")}`
    );
  }
}

/** Assert a caller-supplied gravity. */
export function assertPosition(position: ImagePosition): void {
  if (!(IMAGE_POSITIONS as readonly string[]).includes(position)) {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      `unsupported image position "${String(position)}"`
    );
  }
}

/** MIME type stored alongside converted bytes. */
export function contentTypeFor(format: ImageFormat): string {
  return format === "jpeg" ? "image/jpeg" : `image/${format}`;
}
