---
title: ADR-0143 — Image processing engine and storage conversions in @kwivajs/image
status: Accepted
date: 2026-12-15
---

# ADR-0143 — Image processing engine and storage conversions in `@kwivajs/image`

## Context

PAR-011 adds an image facade with storage conversions. Bun 1.4 ships no image
processing API, and `@types/bun` declares none, so the work must be delegated
to a library. `@kwivajs/image` is a new framework package that depends on
`@kwivajs/core` and `@kwivajs/storage`; app code may not import the engine
directly (AGENTS.md, ADR-0009).

The package has to decode untrusted uploads safely (decompression bombs, huge
pixel counts, multipage files), support the common web formats, and write
converted bytes through the existing `@kwivajs/storage` disk API without adding a
second storage path.

## Decision

1. **sharp is the sealed engine.** sharp 0.35 (libvips) is the only image
   engine. It is imported by exactly one file,
   `packages/image/src/engine/sharp-adapter.ts`, and is registered in the
   engine-seal gate (`test/functionality/engine-imports.test.ts`) with
   `packages/image` as its owner. No sharp type appears outside that adapter:
   the facade speaks a Kwiva-owned `ImageEngine` seam
   (`metadata(input, limits)` and `render(input, options)`).

2. **Why sharp over Bun-native.** There is no Bun-native image API in Bun 1.4
   to wrap, and a pure-TypeScript decoder would be slower and narrower than
   libvips. sharp provides streaming decode, resize/crop/rotate, and encoders
   for every web format behind prebuilt binaries, and it accepts the
   `limitInputPixels` guard we need. The adapter keeps the dependency
   replaceable if Bun adds a native API later.

3. **Input limits and bomb protection.** Defaults are **20 MiB** encoded input
   (`maxBytes`) and **40 megapixels** decoded or produced (`maxPixels`), both
   overridable per pipeline via `image(source, { limits })`. Bytes are checked
   before the engine is called; the header is read before rendering and its
   `width × height` is checked against the cap; the projected output size is
   checked again. sharp is constructed with `limitInputPixels: maxPixels`,
   `pages: 1` (first frame only), `sequentialRead: true` and `failOn: "error"`.
   Animated or multipage inputs are deliberately reduced to one frame.

4. **Format support.** Input: JPEG, PNG, WebP, GIF, AVIF/HEIF and TIFF, as
   reported by the engine header. Output: `jpeg`, `png`, `webp`, `avif`, `gif`
   and `tiff`; HEIF input is normalized to AVIF output. Unknown input formats
   fail closed with `IMAGE_UNSUPPORTED_FORMAT`. SVG and PDF are not accepted.

5. **Conversion semantics.**
   - `resize(width, height?)` preserves aspect ratio (`inside`) by default;
     `{ fit: "fill" }` stretches to the exact box.
   - `crop(width, height, { left?, top? })` extracts a window, centered by
     default and clamped to the current canvas.
   - `cover(width, height, position?)` fills the box and crops overflow.
   - `contain(width, height, { background? })` fits inside the box and pads
     with the background (white by default).
   - `format(name)` selects the encoder; `quality(1..100)` is applied to it.
     Quality is lossy for JPEG/WebP/AVIF/TIFF; for PNG it enables palette
     quantization, otherwise PNG stays lossless at maximum compression.
   - Operations are immutable and applied in call order; dimensions are
     projected against the source header so centered crops and stored metadata
     are correct.

6. **Storage integration.** `store(diskOrName, key, putOptions?)` encodes
   through the same pipeline and writes with `Disk.put`, inferring
   `contentType` from the output format and recording `width`, `height` and
   `format` as object metadata (caller metadata wins). A string is resolved
   with `storage.disk(name)` from `@kwivajs/storage`; a `Disk` instance is used
   as-is. No new storage engine or adapter is introduced.

7. **Conversion registry.** `defineConversions({ thumb: { width, height, fit,
format, quality, position, background } })` validates specs eagerly and
   returns an immutable registry with `convert`/`store`. `useConversions`
   activates one for the standalone `convert` and `storeConversion` helpers.
   The registry lives entirely in `@kwivajs/image`; no model IR or `@kwivajs/data`
   contract changes.

## Consequences

- Apps get one `@kwivajs/image` API and never see sharp; the engine can be
  swapped behind the seam.
- Large or malicious uploads fail with a typed `ImageError` before pixels are
  decoded.
- Conversions are reusable across controllers, jobs and Panel uploads, and
  their output lands in storage with correct content types.
- sharp is a native dependency; prebuilt binaries are required per platform
  and the package inherits libvips' format support.
- Animated images lose their animation after conversion (first frame only).
