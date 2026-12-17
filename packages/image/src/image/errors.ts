// Image errors — Kwiva taxonomy over the shared KwivaError shape (ADR-0143).
// Reuses @kwivajs/core's ErrorCode union; `imageCode` is the package-level detail.

import {
  KwivaError,
  type ErrorCode,
  type KwivaErrorOptions,
} from "@kwivajs/core";

export type ImageErrorCode =
  | "IMAGE_INVALID_SOURCE"
  | "IMAGE_TOO_LARGE"
  | "IMAGE_TOO_MANY_PIXELS"
  | "IMAGE_UNSUPPORTED_FORMAT"
  | "IMAGE_INVALID_OPTION"
  | "IMAGE_UNKNOWN_CONVERSION"
  | "IMAGE_FAILED";

const BASE_CODE: Record<ImageErrorCode, ErrorCode> = {
  IMAGE_INVALID_SOURCE: "VALIDATION",
  IMAGE_TOO_LARGE: "VALIDATION",
  IMAGE_TOO_MANY_PIXELS: "VALIDATION",
  IMAGE_UNSUPPORTED_FORMAT: "CAPABILITY",
  IMAGE_INVALID_OPTION: "VALIDATION",
  IMAGE_UNKNOWN_CONVERSION: "NOT_FOUND",
  IMAGE_FAILED: "INTERNAL",
};

export class ImageError extends KwivaError {
  /** Typed view of the package-level failure. */
  readonly imageCode: ImageErrorCode;

  constructor(
    imageCode: ImageErrorCode,
    message: string,
    options: KwivaErrorOptions = {}
  ) {
    super(BASE_CODE[imageCode], message, options);
    this.name = "ImageError";
    this.imageCode = imageCode;
  }
}

/** `true` when `value` is an ImageError (brand-independent). */
export function isImageError(value: unknown): value is ImageError {
  return value instanceof ImageError;
}

/** The ImageErrorCode of a value, if it carries one. */
export function imageCodeOf(value: unknown): ImageErrorCode | undefined {
  return isImageError(value) ? value.imageCode : undefined;
}
