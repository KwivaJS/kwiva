// `storage.fake()` — in-memory disk plus call recording and assertions
// (ADR-0018 D6). No bucket, no peer dependency, no network.

import { ValidationError } from "@kwiva/core";

import type { StorageBody, StorageCall } from "./contracts";
import { Disk } from "./disk";
import { createMemoryAdapter } from "./files-adapter";

/** A disk backed by the in-memory adapter. */
export class FakeDisk extends Disk {
  constructor() {
    super("fake", { driver: "memory" }, undefined, createMemoryAdapter());
  }
}

/** Handle returned by `storage.fake()`. */
export interface FakeStorage {
  readonly disk: FakeDisk;
  readonly calls: readonly StorageCall[];
  reset(): void;
  restore(): void;
}

export interface UploadAssertionOptions {
  body?: StorageBody;
  contentType?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function bodyEquals(actual: unknown, expected: StorageBody): boolean {
  if (typeof expected === "string" || typeof actual === "string") {
    return actual === expected;
  }
  if (expected instanceof Uint8Array && actual instanceof Uint8Array) {
    return (
      actual.length === expected.length &&
      actual.every((byte, index) => byte === expected[index])
    );
  }
  if (expected instanceof ArrayBuffer && actual instanceof ArrayBuffer) {
    return bodyEquals(new Uint8Array(actual), new Uint8Array(expected));
  }
  return actual === expected;
}

function matchesUpload(
  recorded: unknown,
  expected?: UploadAssertionOptions
): boolean {
  if (expected === undefined) return true;
  if (expected.body === undefined && expected.contentType === undefined)
    return true;
  if (!isRecord(recorded)) return false;
  if (
    expected.contentType !== undefined &&
    recorded.contentType !== expected.contentType
  ) {
    return false;
  }
  return (
    expected.body === undefined || bodyEquals(recorded.body, expected.body)
  );
}

/** Assert an upload of `key` was recorded on the fake disk. */
export async function assertUploaded(
  disk: Disk,
  key: string,
  opts?: UploadAssertionOptions
): Promise<void> {
  const expected = disk.qualify(key);
  const found = disk
    .calls()
    .some(
      (call) =>
        call.method === "put" &&
        call.key === expected &&
        matchesUpload(call.options, opts)
    );
  if (!found) {
    throw new ValidationError(
      `assertUploaded: no upload recorded for "${expected}"`
    );
  }
}

/** Assert a key is present on the disk. */
export async function assertExists(disk: Disk, key: string): Promise<void> {
  if (!(await disk.exists(key))) {
    throw new ValidationError(
      `assertExists: "${key}" is missing on disk "${disk.name}"`
    );
  }
}

/** Assert a key is absent from the disk. */
export async function assertMissing(disk: Disk, key: string): Promise<void> {
  if (await disk.exists(key)) {
    throw new ValidationError(
      `assertMissing: "${key}" exists on disk "${disk.name}"`
    );
  }
}

/** Assert a key was deleted (a delete call was recorded and it is now absent). */
export async function assertDeleted(disk: Disk, key: string): Promise<void> {
  const expected = disk.qualify(key);
  const deleted = disk
    .calls()
    .some((call) => call.method === "delete" && call.key === expected);
  if (!deleted) {
    throw new ValidationError(
      `assertDeleted: no delete recorded for "${expected}"`
    );
  }
  if (await disk.exists(key)) {
    throw new ValidationError(
      `assertDeleted: "${key}" still exists on disk "${disk.name}"`
    );
  }
}
