// Operation model shared by the facade and the engine seam (ADR-0143).
// Operations are plain Kwiva-owned records; the sealed adapter translates
// them to engine calls, and nothing engine-specific leaks back.

import type { ImageFormat, ImageMetadata, ImagePosition } from "./types";

export interface ResizeOperation {
  kind: "resize";
  width: number;
  height?: number;
  fit: "inside" | "fill" | "cover" | "contain";
  position?: ImagePosition;
  background?: string;
}

export interface CropOperation {
  kind: "crop";
  width: number;
  height: number;
  /** Resolved by projection; undefined means "center it". */
  left?: number;
  top?: number;
}

export interface FormatOperation {
  kind: "format";
  format: ImageFormat;
}

export interface QualityOperation {
  kind: "quality";
  quality: number;
}

export type ImageOperation =
  ResizeOperation | CropOperation | FormatOperation | QualityOperation;

/** Operations plus the dimensions/format they produce. */
export interface Projection {
  operations: ImageOperation[];
  width: number;
  height: number;
  format?: ImageFormat;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function projectResize(
  op: ResizeOperation,
  width: number,
  height: number
): { width: number; height: number } {
  if (op.fit === "cover" || op.fit === "contain") {
    return { width: op.width, height: op.height ?? op.width };
  }
  if (op.fit === "fill") {
    return {
      width: op.width,
      height: op.height ?? Math.max(1, Math.round((height * op.width) / width)),
    };
  }
  // inside: preserve aspect ratio within the box.
  if (op.height === undefined) {
    const scale = op.width / width;
    return {
      width: op.width,
      height: Math.max(1, Math.round(height * scale)),
    };
  }
  const scale = Math.min(op.width / width, op.height / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Walk the chain against the source header: resolve centered crops, clamp
 * them to the current canvas, and project the final dimensions and format.
 */
export function projectOperations(
  operations: readonly ImageOperation[],
  metadata: Pick<ImageMetadata, "width" | "height">
): Projection {
  let width = metadata.width;
  let height = metadata.height;
  let format: ImageFormat | undefined;
  const resolved: ImageOperation[] = [];

  for (const op of operations) {
    switch (op.kind) {
      case "resize": {
        const next = projectResize(op, width, height);
        width = next.width;
        height = next.height;
        resolved.push(op);
        break;
      }
      case "crop": {
        const cropWidth = Math.min(op.width, width);
        const cropHeight = Math.min(op.height, height);
        const left = clamp(
          op.left ?? Math.round((width - cropWidth) / 2),
          0,
          width - cropWidth
        );
        const top = clamp(
          op.top ?? Math.round((height - cropHeight) / 2),
          0,
          height - cropHeight
        );
        width = cropWidth;
        height = cropHeight;
        resolved.push({
          ...op,
          width: cropWidth,
          height: cropHeight,
          left,
          top,
        });
        break;
      }
      case "format":
        format = op.format;
        resolved.push(op);
        break;
      case "quality":
        resolved.push(op);
        break;
    }
  }

  return { operations: resolved, width, height, format };
}
