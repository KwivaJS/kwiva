// defineConversions (ADR-0143) — a validated registry of named image
// conversions. The registry is immutable and engine-agnostic; each render goes
// through the @kwivajs/image facade.

import type { Disk, UploadResult } from "@kwivajs/storage";

import { ImageError } from "../image/errors";
import { image } from "../image/pipeline";
import type { ImageSource } from "../image/types";
import type {
  Conversion,
  ConversionMap,
  ConversionOptions,
  ConversionStoreOptions,
  Conversions,
} from "./types";
import { applyConversion, normalizeConversion } from "./validate";

const NAME = /^[A-Za-z][A-Za-z0-9_-]*$/;

function assertMap(map: ConversionMap): void {
  if (map === null || typeof map !== "object" || Array.isArray(map)) {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      "defineConversions expects an object of named conversions"
    );
  }
}

/** Define an immutable set of named conversions. */
export function defineConversions(map: ConversionMap): Conversions {
  assertMap(map);
  const entries = new Map<string, Conversion>();
  for (const [name, spec] of Object.entries(map)) {
    if (!NAME.test(name)) {
      throw new ImageError(
        "IMAGE_INVALID_OPTION",
        `invalid conversion name "${name}"; use letters, digits, "_" or "-"`
      );
    }
    entries.set(name, normalizeConversion(name, spec));
  }

  const get = (name: string): Conversion => {
    const conversion = entries.get(name);
    if (conversion === undefined) {
      throw new ImageError(
        "IMAGE_UNKNOWN_CONVERSION",
        `unknown image conversion "${name}"`,
        { fields: { available: [...entries.keys()] } }
      );
    }
    return conversion;
  };

  return Object.freeze({
    names: Object.freeze([...entries.keys()]),
    has: (name: string) => entries.has(name),
    get,
    convert: (
      source: ImageSource,
      name: string,
      options: ConversionOptions = {}
    ): Promise<Uint8Array> =>
      applyConversion(image(source, options), get(name)).toBuffer(),
    store: (
      source: ImageSource,
      name: string,
      disk: Disk | string,
      key: string,
      options: ConversionStoreOptions = {}
    ): Promise<UploadResult> =>
      applyConversion(image(source, options), get(name)).store(
        disk,
        key,
        options.put
      ),
  });
}
