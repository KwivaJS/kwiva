// Conversion registry tests (ADR-0143): validation, real fixture conversions,
// and the storage-backed helpers.

import { describe, expect, test } from "bun:test";
import {
  createStorage,
  initStorage,
  resetStorage,
  storage,
} from "@kwivajs/storage";

import { defineConversions } from "./define-conversions";
import { fixturePng } from "../image/fixtures/png";
import { image } from "../image/pipeline";
import { convert, storeConversion, useConversions } from "./registry";

async function failureOf(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error("expected the promise to reject");
}

describe("defineConversions", () => {
  test("validates names and specs eagerly", () => {
    expect(() => defineConversions({ "bad name": { width: 8 } })).toThrow();
    expect(() =>
      defineConversions({ thumb: {} as unknown as { width: number } })
    ).toThrow();
    expect(() =>
      defineConversions({ thumb: { width: 8, quality: 200 } })
    ).toThrow();
    expect(() =>
      defineConversions({ thumb: { width: 8, fit: "cover" } })
    ).toThrow();
  });

  test("exposes names and normalized specs", () => {
    const conversions = defineConversions({
      thumb: { width: 8, height: 6, fit: "cover", format: "webp", quality: 70 },
      avatar: { width: 4 },
    });
    expect(conversions.names).toEqual(["thumb", "avatar"]);
    expect(conversions.has("thumb")).toBe(true);
    expect(conversions.get("thumb")).toMatchObject({
      width: 8,
      height: 6,
      fit: "cover",
      format: "webp",
      quality: 70,
    });
  });

  test("rejects unknown conversion names", async () => {
    const conversions = defineConversions({ thumb: { width: 8 } });
    const error = await failureOf(() =>
      conversions.convert(fixturePng(), "nope")
    );
    expect(error).toMatchObject({ imageCode: "IMAGE_UNKNOWN_CONVERSION" });
  });
});

describe("conversion rendering", () => {
  test("cover conversion produces the target box and format", async () => {
    const conversions = defineConversions({
      thumb: { width: 8, height: 6, fit: "cover", format: "webp", quality: 70 },
    });
    const output = await conversions.convert(fixturePng(), "thumb");
    expect(await image(output).metadata()).toMatchObject({
      width: 8,
      height: 6,
      format: "webp",
    });
  });

  test("width-only and inside conversions preserve aspect ratio", async () => {
    const conversions = defineConversions({
      small: { width: 8 },
      inside: { width: 8, height: 8, fit: "inside" },
      contain: { width: 8, height: 8, fit: "contain" },
    });
    expect(
      await image(await conversions.convert(fixturePng(), "small")).metadata()
    ).toMatchObject({ width: 8, height: 6 });
    expect(
      await image(await conversions.convert(fixturePng(), "inside")).metadata()
    ).toMatchObject({ width: 8, height: 6 });
    expect(
      await image(await conversions.convert(fixturePng(), "contain")).metadata()
    ).toMatchObject({ width: 8, height: 8 });
  });

  test("stores a conversion through a disk instance", async () => {
    const storageValue = createStorage({
      default: "memory",
      disks: { memory: { driver: "memory" } },
    });
    try {
      const conversions = defineConversions({
        thumb: { width: 8, height: 6, format: "webp" },
      });
      const result = await conversions.store(
        fixturePng(),
        "thumb",
        storageValue.disk(),
        "thumbs/thumb.webp"
      );
      expect(result.contentType).toBe("image/webp");
      expect(await storageValue.disk().exists("thumbs/thumb.webp")).toBe(true);
    } finally {
      await storageValue.dispose();
    }
  });
});

describe("active conversion registry", () => {
  test("convert and storeConversion use the active registry", async () => {
    initStorage({
      default: "memory",
      disks: { memory: { driver: "memory" } },
    });
    try {
      useConversions({ thumb: { width: 8, height: 6, format: "webp" } });
      const output = await convert(fixturePng(), "thumb");
      expect((await image(output).metadata()).format).toBe("webp");
      await storeConversion(fixturePng(), "thumb", "memory", "active/a.webp");
      expect(await storage.disk("memory").exists("active/a.webp")).toBe(true);
    } finally {
      resetStorage();
    }
  });
});
