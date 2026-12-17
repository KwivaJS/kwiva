// Conversion registry types (ADR-0143). A conversion is a named, validated
// image operation chain; the registry owns no engine of its own.

import type { Disk, PutOptions, UploadResult } from "@kwivajs/storage";

import type {
  ImageFormat,
  ImageOptions,
  ImagePosition,
  ImageSource,
} from "../image/types";

/** How a conversion fits the target box. */
export type ConversionFit = "cover" | "contain" | "inside" | "fill";

/** One named conversion. `width` is required; `height` enables fitting. */
export interface Conversion {
  width: number;
  height?: number;
  fit?: ConversionFit;
  format?: ImageFormat;
  quality?: number;
  position?: ImagePosition;
  background?: string;
}

/** The map accepted by `defineConversions`. */
export type ConversionMap = Record<string, Conversion>;

export interface ConversionOptions extends ImageOptions {}

export interface ConversionStoreOptions extends ConversionOptions {
  /** Storage put options (content type is inferred when omitted). */
  put?: PutOptions;
}

/** A validated, immutable set of named conversions. */
export interface Conversions {
  readonly names: readonly string[];
  has(name: string): boolean;
  get(name: string): Conversion;
  convert(
    source: ImageSource,
    name: string,
    options?: ConversionOptions
  ): Promise<Uint8Array>;
  store(
    source: ImageSource,
    name: string,
    disk: Disk | string,
    key: string,
    options?: ConversionStoreOptions
  ): Promise<UploadResult>;
}
