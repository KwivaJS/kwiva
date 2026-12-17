// Image pipeline (ADR-0143): `image(source)` builds an immutable chain that is
// rendered by the sealed engine and optionally written through storage.

import type { Disk, PutOptions, UploadResult } from "@kwivajs/storage";

import { getImageEngine } from "../engine/registry";
import type { ImageEngine } from "../engine/types";
import { writeImage } from "../storage/write";
import {
  assertFormat,
  assertPosition,
  assertSupportedInput,
  contentTypeFor,
  normalizeFormat,
} from "./formats";
import { ImageError, isImageError } from "./errors";
import { assertPixels, resolveLimits } from "./limits";
import { projectOperations, type ImageOperation } from "./operations";
import { readSource } from "./source";
import type {
  ContainOptions,
  CropOptions,
  Image,
  ImageFormat,
  ImageLimits,
  ImageMetadata,
  ImageOptions,
  ImagePosition,
  ImageSource,
  ResizeOptions,
} from "./types";

interface Rendered {
  data: Uint8Array;
  width: number;
  height: number;
  format: ImageFormat;
}

function assertDimension(value: number, field: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      `image ${field} must be a positive integer`
    );
  }
}

function assertOffset(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      `image ${field} must be a non-negative integer`
    );
  }
}

function assertQuality(value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      "image quality must be an integer between 1 and 100"
    );
  }
}

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

function assertColor(value: string): void {
  if (!HEX_COLOR.test(value)) {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      `image background must be a hex colour (#rgb, #rgba, #rrggbb or #rrggbbaa), got "${value}"`
    );
  }
}

class ImagePipeline implements Image {
  constructor(
    private readonly source: ImageSource,
    private readonly operations: readonly ImageOperation[],
    private readonly engine: ImageEngine,
    private readonly limits: ImageLimits
  ) {}

  private with(operation: ImageOperation): ImagePipeline {
    return new ImagePipeline(
      this.source,
      [...this.operations, operation],
      this.engine,
      this.limits
    );
  }

  resize(width: number, height?: number, options: ResizeOptions = {}): Image {
    assertDimension(width, "width");
    if (height !== undefined) assertDimension(height, "height");
    return this.with({
      kind: "resize",
      width,
      height,
      fit: options.fit ?? "inside",
    });
  }

  crop(width: number, height: number, options: CropOptions = {}): Image {
    assertDimension(width, "width");
    assertDimension(height, "height");
    if (options.left !== undefined) assertOffset(options.left, "left");
    if (options.top !== undefined) assertOffset(options.top, "top");
    return this.with({
      kind: "crop",
      width,
      height,
      left: options.left,
      top: options.top,
    });
  }

  cover(
    width: number,
    height: number,
    position: ImagePosition = "center"
  ): Image {
    assertDimension(width, "width");
    assertDimension(height, "height");
    assertPosition(position);
    return this.with({
      kind: "resize",
      width,
      height,
      fit: "cover",
      position,
    });
  }

  contain(width: number, height: number, options: ContainOptions = {}): Image {
    assertDimension(width, "width");
    assertDimension(height, "height");
    const background = options.background ?? "#ffffff";
    assertColor(background);
    return this.with({
      kind: "resize",
      width,
      height,
      fit: "contain",
      background,
    });
  }

  format(format: ImageFormat): Image {
    assertFormat(format);
    return this.with({ kind: "format", format });
  }

  quality(quality: number): Image {
    assertQuality(quality);
    return this.with({ kind: "quality", quality });
  }

  async metadata(): Promise<ImageMetadata> {
    const input = await readSource(this.source, this.limits);
    const metadata = await this.readMetadata(input);
    assertPixels(metadata, this.limits);
    assertSupportedInput(metadata.format);
    return metadata;
  }

  async toBuffer(): Promise<Uint8Array> {
    return (await this.render()).data;
  }

  async store(
    diskOrName: Disk | string,
    key: string,
    options: PutOptions = {}
  ): Promise<UploadResult> {
    const rendered = await this.render();
    return writeImage(diskOrName, key, rendered.data, {
      ...options,
      contentType: options.contentType ?? contentTypeFor(rendered.format),
      metadata: {
        width: String(rendered.width),
        height: String(rendered.height),
        format: rendered.format,
        ...options.metadata,
      },
    });
  }

  private async readMetadata(input: Uint8Array): Promise<ImageMetadata> {
    try {
      return await this.engine.metadata(input, this.limits);
    } catch (cause) {
      if (isImageError(cause)) throw cause;
      throw new ImageError("IMAGE_FAILED", "could not read image metadata", {
        cause,
      });
    }
  }

  private async render(): Promise<Rendered> {
    const input = await readSource(this.source, this.limits);
    const metadata = await this.readMetadata(input);
    assertPixels(metadata, this.limits);
    const format = assertSupportedInput(metadata.format);
    const projection = projectOperations(this.operations, metadata);
    assertPixels(projection, this.limits);
    let data: Uint8Array;
    try {
      data = await this.engine.render(input, {
        operations: projection.operations,
        limits: this.limits,
        metadata,
      });
    } catch (cause) {
      if (isImageError(cause)) throw cause;
      throw new ImageError("IMAGE_FAILED", "image conversion failed", {
        cause,
      });
    }
    return {
      data,
      width: projection.width,
      height: projection.height,
      format: projection.format ?? normalizeFormat(metadata.format) ?? format,
    };
  }
}

/** Start an image pipeline over a path, bytes, or Blob. */
export function image(source: ImageSource, options: ImageOptions = {}): Image {
  return createImage(source, getImageEngine(), options);
}

/** Injection seam for tests: build a pipeline over an explicit engine. */
export function createImage(
  source: ImageSource,
  engine: ImageEngine,
  options: ImageOptions = {}
): Image {
  return new ImagePipeline(source, [], engine, resolveLimits(options.limits));
}
