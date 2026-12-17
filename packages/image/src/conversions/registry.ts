// Active conversion registry + standalone helpers (ADR-0143). `defineConversions`
// returns a registry; `useConversions` makes one the process-wide default that
// `convert`/`storeConversion` read.

import { defineConversions } from "./define-conversions";
import type {
  ConversionMap,
  ConversionOptions,
  ConversionStoreOptions,
  Conversions,
} from "./types";
import type { Disk, UploadResult } from "@kwivajs/storage";
import type { ImageSource } from "../image/types";

function isConversions(
  value: Conversions | ConversionMap
): value is Conversions {
  const candidate = value as Conversions;
  return (
    value !== null &&
    typeof value === "object" &&
    Array.isArray(candidate.names) &&
    typeof candidate.convert === "function" &&
    typeof candidate.store === "function"
  );
}

let active: Conversions | undefined;

/** Make a registry (or a raw map) the default for the standalone helpers. */
export function useConversions(
  input: Conversions | ConversionMap
): Conversions {
  active = isConversions(input) ? input : defineConversions(input);
  return active;
}

/** The active registry (empty until one is defined). */
export function getConversions(): Conversions {
  active ??= defineConversions({});
  return active;
}

/** Convert with the active registry. */
export function convert(
  source: ImageSource,
  name: string,
  options?: ConversionOptions
): Promise<Uint8Array> {
  return getConversions().convert(source, name, options);
}

/** Convert and store with the active registry. */
export function storeConversion(
  source: ImageSource,
  name: string,
  disk: Disk | string,
  key: string,
  options?: ConversionStoreOptions
): Promise<UploadResult> {
  return getConversions().store(source, name, disk, key, options);
}
