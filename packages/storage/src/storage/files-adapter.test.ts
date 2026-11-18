// Sealed-adapter tests: memory + fs round-trips, invalid driver, error mapping.
// No network and no provider peers are used.

import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { StorageError, type StorageErrorCode } from "./errors";
import {
  createFilesAdapter,
  createMemoryAdapter,
  mapFilesError,
} from "./files-adapter";
import type { StorageAdapter } from "./contracts";

const FILES_ERROR_BRAND = Symbol.for("files-sdk.FilesError");

function synthetic(code: string, message: string): unknown {
  return Object.assign(new Error(message), {
    [FILES_ERROR_BRAND]: true,
    code,
    message,
  });
}

async function roundTrip(disk: StorageAdapter): Promise<void> {
  const uploaded = await disk.upload("docs/readme.txt", "hello", {
    contentType: "text/plain",
  });
  expect(uploaded.key).toBe("docs/readme.txt");
  expect(await disk.exists("docs/readme.txt")).toBe(true);
  expect(await disk.exists("docs/absent.txt")).toBe(false);
  expect((await disk.download("docs/readme.txt")).text()).resolves.toBe(
    "hello"
  );
  expect((await disk.head("docs/readme.txt")).size).toBe(5);
  expect((await disk.list({ prefix: "docs/" })).items).toHaveLength(1);
  expect(await disk.listAll()).toHaveLength(1);
  expect(await disk.search("docs/*.txt")).toHaveLength(1);
  await disk.copy("docs/readme.txt", "docs/copy.txt");
  await disk.move("docs/copy.txt", "docs/moved.txt");
  expect(await disk.exists("docs/moved.txt")).toBe(true);
  await disk.delete("docs/readme.txt");
  expect(await disk.exists("docs/readme.txt")).toBe(false);
}

describe("files-adapter", () => {
  test("memory adapter round-trip", async () => {
    await roundTrip(await createMemoryAdapter());
  });

  test("fs adapter round-trip in a temp dir", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-storage-"));
    // Left in place: unlinking while handles settle races on Windows.
    const disk = await createFilesAdapter("local", { driver: "local", root });
    await roundTrip(disk);
  });

  test("unknown driver fails closed with STORAGE_INVALID", async () => {
    try {
      await createFilesAdapter("bad", { driver: "nope" as never });
      throw new Error("expected rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(StorageError);
      expect((error as StorageError).storageCode).toBe("STORAGE_INVALID");
    }
  });

  test("head of a missing key maps to STORAGE_NOT_FOUND", async () => {
    const disk = await createMemoryAdapter();
    try {
      await disk.head("absent.txt");
      throw new Error("expected rejection");
    } catch (error) {
      expect((error as StorageError).storageCode).toBe("STORAGE_NOT_FOUND");
    }
  });

  test("FilesError codes map to the Kwiva taxonomy", () => {
    const cases: Array<[string, StorageErrorCode]> = [
      ["NotFound", "STORAGE_NOT_FOUND"],
      ["Conflict", "STORAGE_CONFLICT"],
      ["ReadOnly", "STORAGE_CONFLICT"],
      ["Invalid", "STORAGE_INVALID"],
      ["Unsupported", "STORAGE_INVALID"],
      ["Unauthorized", "STORAGE_UNAVAILABLE"],
      ["Provider", "STORAGE_UNAVAILABLE"],
    ];
    for (const [code, expected] of cases) {
      expect(mapFilesError(synthetic(code, code)).storageCode).toBe(expected);
    }
    expect(mapFilesError(new Error("boom")).storageCode).toBe(
      "STORAGE_UNAVAILABLE"
    );
  });

  test("invalid fs key maps to STORAGE_INVALID", async () => {
    const root = mkdtempSync(join(tmpdir(), "kwiva-storage-invalid-"));
    const disk = await createFilesAdapter("local", { driver: "local", root });
    try {
      await disk.upload("../escape.txt", "nope");
      throw new Error("expected rejection");
    } catch (error) {
      expect((error as StorageError).storageCode).toBe("STORAGE_INVALID");
    }
  });
});
