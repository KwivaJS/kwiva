// Conversion validation and application (ADR-0143). Specs are normalized once
// at definition time; applying one is just a sequence of pipeline calls.

import { ImageError } from "../image/errors";
import { assertFormat, assertPosition } from "../image/formats";
import type { Image } from "../image/types";
import type { Conversion, ConversionFit } from "./types";

const FITS: readonly ConversionFit[] = ["cover", "contain", "inside", "fill"];

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

function dimension(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      `conversion ${field} must be a positive integer`
    );
  }
  return value;
}

function quality(value: unknown, field: string): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 100
  ) {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      `conversion ${field} must be an integer between 1 and 100`
    );
  }
  return value;
}

/** Validate one spec and copy only the defined fields. */
export function normalizeConversion(
  name: string,
  spec: Conversion
): Conversion {
  if (spec === null || typeof spec !== "object") {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      `conversion "${name}" must be an object`
    );
  }
  const width = dimension(spec.width, `${name}.width`);
  const height =
    spec.height === undefined
      ? undefined
      : dimension(spec.height, `${name}.height`);
  if (spec.fit !== undefined) {
    if (!FITS.includes(spec.fit)) {
      throw new ImageError(
        "IMAGE_INVALID_OPTION",
        `conversion "${name}" has unsupported fit "${String(spec.fit)}"`
      );
    }
    if (height === undefined) {
      throw new ImageError(
        "IMAGE_INVALID_OPTION",
        `conversion "${name}" needs height when fit is set`
      );
    }
  }
  if (spec.format !== undefined) assertFormat(spec.format);
  if (spec.position !== undefined) assertPosition(spec.position);
  if (spec.background !== undefined && !HEX_COLOR.test(spec.background)) {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      `conversion "${name}" background must be a hex colour`
    );
  }
  const normalized: Conversion = { width };
  if (height !== undefined) normalized.height = height;
  if (spec.fit !== undefined) normalized.fit = spec.fit;
  if (spec.format !== undefined) normalized.format = spec.format;
  if (spec.quality !== undefined) {
    normalized.quality = quality(spec.quality, `${name}.quality`);
  }
  if (spec.position !== undefined) normalized.position = spec.position;
  if (spec.background !== undefined) {
    normalized.background = spec.background;
  }
  return Object.freeze(normalized);
}

/** Apply a normalized conversion to a pipeline. */
export function applyConversion(
  pipeline: Image,
  conversion: Conversion
): Image {
  let next = pipeline;
  if (conversion.height !== undefined) {
    switch (conversion.fit ?? "cover") {
      case "cover":
        next = next.cover(
          conversion.width,
          conversion.height,
          conversion.position
        );
        break;
      case "contain":
        next = next.contain(
          conversion.width,
          conversion.height,
          conversion.background === undefined
            ? undefined
            : { background: conversion.background }
        );
        break;
      case "inside":
        next = next.resize(conversion.width, conversion.height);
        break;
      case "fill":
        next = next.resize(conversion.width, conversion.height, {
          fit: "fill",
        });
        break;
    }
  } else {
    next = next.resize(conversion.width);
  }
  if (conversion.format !== undefined) next = next.format(conversion.format);
  if (conversion.quality !== undefined) {
    next = next.quality(conversion.quality);
  }
  return next;
}
