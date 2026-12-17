// Storage bridge (ADR-0143): resolve a Disk or a disk name through
// @kwivajs/storage and write encoded bytes. No second storage engine exists.

import { storage } from "@kwivajs/storage";
import type {
  Disk,
  PutOptions,
  StorageBody,
  UploadResult,
} from "@kwivajs/storage";

import { ImageError } from "../image/errors";

/** A disk instance, or the name of a configured disk. */
export type ImageDisk = Disk | string;

/** Resolve a Disk instance or a configured disk name. */
export function resolveImageDisk(diskOrName: ImageDisk): Disk {
  if (typeof diskOrName !== "string") return diskOrName;
  const name = diskOrName.trim();
  if (name === "") {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      "storage disk name must not be empty"
    );
  }
  return storage.disk(name);
}

/** Write encoded image bytes to a disk, validating the key eagerly. */
export async function writeImage(
  diskOrName: ImageDisk,
  key: string,
  body: StorageBody,
  options?: PutOptions
): Promise<UploadResult> {
  if (key.trim() === "") {
    throw new ImageError(
      "IMAGE_INVALID_OPTION",
      "storage key must not be empty"
    );
  }
  return resolveImageDisk(diskOrName).put(key, body, options);
}
