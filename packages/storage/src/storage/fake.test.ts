import { describe, expect, test } from "bun:test";
import { ValidationError } from "@kwivajs/core";

import {
  assertDeleted,
  assertExists,
  assertMissing,
  assertUploaded,
  FakeDisk,
} from "./fake";

describe("storage.fake() assertions", () => {
  test("assertUploaded matches key, body and contentType", async () => {
    const disk = new FakeDisk();
    await disk.put("a.txt", "hello", { contentType: "text/plain" });
    await expect(assertUploaded(disk, "a.txt")).resolves.toBeUndefined();
    await expect(
      assertUploaded(disk, "a.txt", {
        body: "hello",
        contentType: "text/plain",
      })
    ).resolves.toBeUndefined();
  });

  test("assertUploaded fails when nothing matches", async () => {
    const disk = new FakeDisk();
    await disk.put("a.txt", "hello");
    await expect(assertUploaded(disk, "b.txt")).rejects.toThrow(
      ValidationError
    );
    await expect(
      assertUploaded(disk, "a.txt", { body: "different" })
    ).rejects.toThrow(ValidationError);
  });

  test("assertExists / assertMissing", async () => {
    const disk = new FakeDisk();
    await expect(assertMissing(disk, "a.txt")).resolves.toBeUndefined();
    await disk.put("a.txt", "hello");
    await expect(assertExists(disk, "a.txt")).resolves.toBeUndefined();
    await expect(assertExists(disk, "b.txt")).rejects.toThrow(ValidationError);
    await expect(assertMissing(disk, "a.txt")).rejects.toThrow(ValidationError);
  });

  test("assertDeleted requires a delete call and absence", async () => {
    const disk = new FakeDisk();
    await disk.put("a.txt", "hello");
    await expect(assertDeleted(disk, "a.txt")).rejects.toThrow(ValidationError);
    await disk.delete("a.txt");
    await expect(assertDeleted(disk, "a.txt")).resolves.toBeUndefined();
  });
});
