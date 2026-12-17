// Engine seam (ADR-0143): the only shape the facade knows. The sharp adapter
// implements it; tests substitute a fake without touching the seal.

import type { ImageOperation } from "../image/operations";
import type { ImageLimits, ImageMetadata } from "../image/types";

export interface RenderOptions {
  operations: readonly ImageOperation[];
  limits: ImageLimits;
  metadata: ImageMetadata;
}

/** What an image engine must provide: a header read and a render. */
export interface ImageEngine {
  metadata(input: Uint8Array, limits: ImageLimits): Promise<ImageMetadata>;
  render(input: Uint8Array, options: RenderOptions): Promise<Uint8Array>;
}
