// Pipeline facade tests (ADR-0143): fake engine for unit behavior, the real
// sealed engine for the end-to-end fixture path.

import { describe, expect, test } from "bun:test";
import { createStorage } from "@kwivajs/storage";

import type { ImageEngine, RenderOptions } from "../engine/types";
import { fixturePng } from "./fixtures/png";
import { createImage, image } from "./pipeline";
import type { ImageLimits, ImageMetadata, ImageSource } from "./types";

interface FakeEngine extends ImageEngine {
  readonly renders: RenderOptions[];
  readonly metadataLimits: ImageLimits[];
}

function createFakeEngine(
  options: {
    metadata?: Partial<ImageMetadata>;
    output?: Uint8Array;
  } = {}
): FakeEngine {
  const renders: RenderOptions[] = [];
  const metadataLimits: ImageLimits[] = [];
  return {
    renders,
    metadataLimits,
    async metadata(_input, limits) {
      metadataLimits.push(limits);
      return {
        width: 16,
        height: 12,
        format: "png",
        size: 128,
        ...options.metadata,
      };
    },
    async render(_input, renderOptions) {
      renders.push(renderOptions);
      return options.output ?? new Uint8Array([1, 2, 3]);
    },
  };
}

async function failureOf(run: Promise<unknown>): Promise<unknown> {
  try {
    await run;
  } catch (error) {
    return error;
  }
  throw new Error("expected the promise to reject");
}

describe("image pipeline", () => {
  test("chains operations in order and stays immutable", async () => {
    const engine = createFakeEngine();
    const base = createImage(fixturePng(), engine);
    await base.resize(8).format("webp").quality(70).toBuffer();
    expect(engine.renders).toHaveLength(1);
    expect(engine.renders[0]?.operations.map((op) => op.kind)).toEqual([
      "resize",
      "format",
      "quality",
    ]);
    await base.toBuffer();
    expect(engine.renders[1]?.operations).toEqual([]);
  });

  test("projects centered crops against the current canvas", async () => {
    const engine = createFakeEngine();
    await createImage(fixturePng(), engine).cover(8, 8).crop(4, 4).toBuffer();
    const crop = engine.renders[0]?.operations.find((op) => op.kind === "crop");
    expect(crop).toMatchObject({ width: 4, height: 4, left: 2, top: 2 });
  });

  test("metadata reads the header with the resolved limits", async () => {
    const engine = createFakeEngine();
    const metadata = await createImage(fixturePng(), engine, {
      limits: { maxPixels: 500 },
    }).metadata();
    expect(metadata).toMatchObject({ width: 16, height: 12, format: "png" });
    expect(engine.metadataLimits[0]?.maxPixels).toBe(500);
  });

  test("rejects metadata over the pixel cap", async () => {
    const engine = createFakeEngine({
      metadata: { width: 1000, height: 1000 },
    });
    const error = await failureOf(
      createImage(fixturePng(), engine, {
        limits: { maxPixels: 1000 },
      }).toBuffer()
    );
    expect(error).toMatchObject({
      name: "ImageError",
      imageCode: "IMAGE_TOO_MANY_PIXELS",
    });
  });

  test("rejects bytes over the byte cap before the engine runs", async () => {
    const engine = createFakeEngine();
    const error = await failureOf(
      createImage(new Uint8Array(64), engine, {
        limits: { maxBytes: 32 },
      }).toBuffer()
    );
    expect(error).toMatchObject({
      name: "ImageError",
      imageCode: "IMAGE_TOO_LARGE",
    });
    expect(engine.metadataLimits).toHaveLength(0);
  });

  test("rejects an unsupported source value", async () => {
    const engine = createFakeEngine();
    const error = await failureOf(
      createImage(42 as unknown as ImageSource, engine).toBuffer()
    );
    expect(error).toMatchObject({
      name: "ImageError",
      imageCode: "IMAGE_INVALID_SOURCE",
    });
  });

  test("store writes encoded bytes through a storage disk", async () => {
    const storage = createStorage({
      default: "memory",
      disks: { memory: { driver: "memory" } },
    });
    try {
      const engine = createFakeEngine({ output: new Uint8Array([9, 8, 7]) });
      const result = await createImage(fixturePng(), engine)
        .format("webp")
        .store(storage.disk(), "converted/thumb.webp");
      expect(result.contentType).toBe("image/webp");
      const stored = await storage.disk().get("converted/thumb.webp");
      expect(new Uint8Array(await stored.arrayBuffer())).toEqual(
        new Uint8Array([9, 8, 7])
      );
    } finally {
      await storage.dispose();
    }
  });
});

describe("sharp engine (fixture)", () => {
  test("metadata reports the fixture dimensions and format", async () => {
    expect(await image(fixturePng()).metadata()).toMatchObject({
      width: 16,
      height: 12,
      format: "png",
      size: 677,
    });
  });

  test("resize preserves aspect ratio, cover and contain fill the box", async () => {
    const resized = await image(fixturePng()).resize(8).toBuffer();
    expect(await image(resized).metadata()).toMatchObject({
      width: 8,
      height: 6,
    });

    const covered = await image(fixturePng()).cover(8, 8).toBuffer();
    expect(await image(covered).metadata()).toMatchObject({
      width: 8,
      height: 8,
    });

    const contained = await image(fixturePng()).contain(8, 8).toBuffer();
    expect(await image(contained).metadata()).toMatchObject({
      width: 8,
      height: 8,
    });
  });

  test("crop resolves the centered window", async () => {
    const cropped = await image(fixturePng()).crop(8, 6).toBuffer();
    expect(await image(cropped).metadata()).toMatchObject({
      width: 8,
      height: 6,
    });
  });

  test("format and quality reach the encoder", async () => {
    const webp = await image(fixturePng())
      .format("webp")
      .quality(60)
      .toBuffer();
    expect((await image(webp).metadata()).format).toBe("webp");

    const low = await image(fixturePng()).format("jpeg").quality(5).toBuffer();
    const high = await image(fixturePng())
      .format("jpeg")
      .quality(95)
      .toBuffer();
    expect(low.byteLength).not.toBe(high.byteLength);
  });

  test("rejects a real input over a tiny byte cap", async () => {
    const error = await failureOf(
      image(fixturePng(), { limits: { maxBytes: 100 } }).toBuffer()
    );
    expect(error).toMatchObject({ imageCode: "IMAGE_TOO_LARGE" });
  });

  test("round-trips through storage", async () => {
    const storage = createStorage({
      default: "memory",
      disks: { memory: { driver: "memory" } },
    });
    try {
      await image(fixturePng())
        .format("webp")
        .quality(70)
        .store(storage.disk(), "thumbs/source.webp");
      const stored = await storage.disk().get("thumbs/source.webp");
      expect(stored.contentType).toBe("image/webp");
      const metadata = await image(await stored.arrayBuffer()).metadata();
      expect(metadata).toMatchObject({ width: 16, height: 12, format: "webp" });
    } finally {
      await storage.dispose();
    }
  });
});
