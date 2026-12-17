// Image facade types (ADR-0143). Everything here is Kwiva-owned: no engine
// type appears in the public contract, so app code never sees sharp.

import type { Disk, PutOptions, UploadResult } from "@kwivajs/storage";

/** Accepted source: a path, raw bytes, or a Blob (`Bun.file()` is a Blob). */
export type ImageSource = string | Uint8Array | ArrayBuffer | Blob;

/** Output formats the sealed engine can encode. */
export const IMAGE_FORMATS = [
  "jpeg",
  "png",
  "webp",
  "avif",
  "gif",
  "tiff",
] as const;

export type ImageFormat = (typeof IMAGE_FORMATS)[number];

/** Gravity used by cover/resize when cropping overflow. */
export const IMAGE_POSITIONS = [
  "center",
  "top",
  "right",
  "bottom",
  "left",
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
] as const;

export type ImagePosition = (typeof IMAGE_POSITIONS)[number];

/** Decoded-header facts about an image, plus the source byte size. */
export interface ImageMetadata {
  width: number;
  height: number;
  /** Engine format name, normalized (`jpg` becomes `jpeg`). */
  format: string;
  /** Size of the encoded input in bytes. */
  size: number;
  channels?: number;
  hasAlpha?: boolean;
}

/** Input guards applied before any pixel is decoded. */
export interface ImageLimits {
  /** Maximum encoded input size in bytes. */
  maxBytes: number;
  /** Maximum width × height the engine may decode or produce. */
  maxPixels: number;
}

/** Per-pipeline overrides for the default limits. */
export interface ImageOptions {
  limits?: Partial<ImageLimits>;
}

export interface ResizeOptions {
  /** `inside` preserves aspect ratio (default); `fill` stretches exactly. */
  fit?: "inside" | "fill";
}

export interface CropOptions {
  /** Left offset; defaults to centering the crop window. */
  left?: number;
  /** Top offset; defaults to centering the crop window. */
  top?: number;
}

export interface ContainOptions {
  /** Padding colour for the letterbox; defaults to white. */
  background?: string;
}

/** A chainable, immutable image pipeline. */
export interface Image {
  resize(width: number, height?: number, options?: ResizeOptions): Image;
  crop(width: number, height: number, options?: CropOptions): Image;
  cover(width: number, height: number, position?: ImagePosition): Image;
  contain(width: number, height: number, options?: ContainOptions): Image;
  format(format: ImageFormat): Image;
  quality(quality: number): Image;
  /** Encode the pipeline to bytes. */
  toBuffer(): Promise<Uint8Array>;
  /** Encode and write through `@kwivajs/storage` (a Disk or disk name). */
  store(
    diskOrName: Disk | string,
    key: string,
    options?: PutOptions
  ): Promise<UploadResult>;
  /** Read the source header without applying operations. */
  metadata(): Promise<ImageMetadata>;
}
