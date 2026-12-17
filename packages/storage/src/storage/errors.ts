// Storage errors — Kwiva taxonomy over the shared KwivaError shape (ADR-0018).
// Codes are part of @kwivajs/core's ErrorCode union and mapped to HTTP statuses
// in @kwivajs/http's error-map.

import { KwivaError, type KwivaErrorOptions } from "@kwivajs/core";

export type StorageErrorCode =
  | "STORAGE_NOT_FOUND"
  | "STORAGE_CONFLICT"
  | "STORAGE_INVALID"
  | "STORAGE_UNAVAILABLE"
  | "STORAGE_TENANT_REQUIRED";

export class StorageError extends KwivaError {
  /** Typed view of `code` (which core types as its wider `ErrorCode`). */
  readonly storageCode: StorageErrorCode;

  constructor(
    code: StorageErrorCode,
    message: string,
    options: KwivaErrorOptions = {}
  ) {
    super(code, message, options);
    this.name = "StorageError";
    this.storageCode = code;
  }
}

/** `true` when `value` is a StorageError (brand-independent). */
export function isStorageError(value: unknown): value is StorageError {
  return value instanceof StorageError;
}

/** The StorageErrorCode of a value, if it carries one. */
export function storageCodeOf(value: unknown): StorageErrorCode | undefined {
  return isStorageError(value) ? value.storageCode : undefined;
}
