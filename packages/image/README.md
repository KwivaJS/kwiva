# @kwivajs/image

Image processing for Kwiva: one chainable pipeline over a sealed engine, plus
storage-backed conversions (ADR-0143).

## What it owns

- `image(source)` with `resize`, `crop`, `cover`, `contain`, `format`,
  `quality`, `toBuffer`, `store(diskOrName, key)` and `metadata()`.
- The conversion registry (`defineConversions`) with `convert` and
  `storeConversion` helpers.
- The engine seal: `sharp` is imported only by
  `src/engine/sharp-adapter.ts`.

## Usage

```ts
import { image } from "@kwivajs/image";

const thumb = await image("./photo.jpg")
  .cover(128, 128)
  .format("webp")
  .quality(80)
  .toBuffer();

await image(await request.blob())
  .contain(640, 480)
  .store("uploads", "avatars/user-1.png");
```

## Conversions

```ts
import {
  convert,
  defineConversions,
  storeConversion,
  useConversions,
} from "@kwivajs/image";
import { storage } from "@kwivajs/storage";

const conversions = defineConversions({
  thumb: { width: 128, height: 128, fit: "cover", format: "webp", quality: 80 },
});

await conversions.convert("./photo.jpg", "thumb");
const disk = storage.disk("uploads");
await conversions.store("./photo.jpg", "thumb", disk, "thumb.webp");

// Or activate the registry for the standalone helpers:
useConversions(conversions);
await convert("./photo.jpg", "thumb");
await storeConversion("./photo.jpg", "thumb", "uploads", "thumb.webp");
```

## Limits

Untrusted input is capped at 20 MiB and 40 megapixels by default. Override per
pipeline with `image(source, { limits: { maxBytes, maxPixels } })`. Inputs are
decoded single-frame, with the pixel cap enforced by the engine as well.
