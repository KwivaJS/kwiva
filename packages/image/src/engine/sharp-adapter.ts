// The one sealed engine boundary for @kwivajs/image (ADR-0143, ADR-0009).
// `sharp` may be imported ONLY here; test/functionality/engine-imports.test.ts
// enforces that no other package imports it.

import sharp from "sharp";

import type { ImageOperation } from "../image/operations";
import type { ImageFormat, ImageLimits, ImageMetadata } from "../image/types";
import type { ImageEngine, RenderOptions } from "./types";

type SharpInstance = ReturnType<typeof sharp>;
type SharpInputOptions = NonNullable<Parameters<typeof sharp>[1]>;

/**
 * Hardened constructor options: the pixel cap and single-page decode are the
 * decompression-bomb guards, `sequentialRead` keeps memory bounded, and
 * `failOn: "error"` rejects malformed input instead of guessing.
 */
function inputOptions(limits: ImageLimits): SharpInputOptions {
  return {
    limitInputPixels: limits.maxPixels,
    sequentialRead: true,
    failOn: "error",
    pages: 1,
  };
}

function applyOperation(
  pipeline: SharpInstance,
  op: ImageOperation
): SharpInstance {
  switch (op.kind) {
    case "resize":
      return pipeline.resize({
        width: op.width,
        height: op.height,
        fit: op.fit,
        position: op.position,
        background: op.background,
      });
    case "crop":
      return pipeline.extract({
        left: op.left ?? 0,
        top: op.top ?? 0,
        width: op.width,
        height: op.height,
      });
    default:
      return pipeline;
  }
}

function lastFormat(
  operations: readonly ImageOperation[]
): ImageFormat | undefined {
  let format: ImageFormat | undefined;
  for (const op of operations) {
    if (op.kind === "format") format = op.format;
  }
  return format;
}

function lastQuality(
  operations: readonly ImageOperation[]
): number | undefined {
  let quality: number | undefined;
  for (const op of operations) {
    if (op.kind === "quality") quality = op.quality;
  }
  return quality;
}

function formatOf(metadataFormat: string): ImageFormat {
  switch (metadataFormat.toLowerCase()) {
    case "jpg":
    case "jpeg":
      return "jpeg";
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
      return "png";
  }
}

function applyOutput(
  pipeline: SharpInstance,
  format: ImageFormat,
  quality: number | undefined
): SharpInstance {
  switch (format) {
    case "jpeg":
      return pipeline.jpeg(
        quality === undefined ? {} : { quality, mozjpeg: true }
      );
    case "png":
      return pipeline.png(
        quality === undefined
          ? { compressionLevel: 9 }
          : { compressionLevel: 9, palette: true, quality }
      );
    case "webp":
      return pipeline.webp(quality === undefined ? {} : { quality });
    case "avif":
      return pipeline.avif(quality === undefined ? {} : { quality });
    case "gif":
      return pipeline.gif();
    case "tiff":
      return pipeline.tiff(quality === undefined ? {} : { quality });
  }
}

/** Create the production engine backed by sharp/libvips. */
export function createSharpEngine(): ImageEngine {
  return {
    async metadata(
      input: Uint8Array,
      limits: ImageLimits
    ): Promise<ImageMetadata> {
      const meta = await sharp(input, inputOptions(limits)).metadata();
      return {
        width: meta.width,
        height: meta.height,
        format: meta.format,
        size: input.byteLength,
        channels: meta.channels,
        hasAlpha: meta.hasAlpha,
      };
    },

    async render(
      input: Uint8Array,
      options: RenderOptions
    ): Promise<Uint8Array> {
      let pipeline = sharp(input, inputOptions(options.limits));
      for (const op of options.operations)
        pipeline = applyOperation(pipeline, op);
      const format =
        lastFormat(options.operations) ?? formatOf(options.metadata.format);
      pipeline = applyOutput(pipeline, format, lastQuality(options.operations));
      return new Uint8Array(await pipeline.toBuffer());
    },
  };
}
