# @kwivajs/image

Image processing for Kwiva: one chainable pipeline over a sealed engine, plus
storage-backed conversions.

## Install

```bash
bun add @kwivajs/image
```

## Quick start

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

The pipeline covers `resize`, `crop`, `cover`, `contain`, `format`, `quality`,
`toBuffer`, `store(diskOrName, key)` and `metadata()`.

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

## What you get

- A chainable pipeline with format conversion, resizing, cropping and quality
  control.
- Storage-backed writes and a conversion registry (`defineConversions`) with
  `convert` and `storeConversion` helpers.
- An engine seal: the native image engine is imported by exactly one adapter
  file inside this package.

## How it fits

`@kwivajs/image` depends on `@kwivajs/core` and `@kwivajs/storage`, so a
conversion can be written straight to a disk or a tenant-scoped key.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [Image processing ADR](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/adr/ADR-0143-image-processing-engine.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md)
