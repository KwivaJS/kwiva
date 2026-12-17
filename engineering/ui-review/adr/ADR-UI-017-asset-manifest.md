# ADR-UI-017 — Asset manifest

Status: Accepted

## Context

`AssetManifest { entry?, files?, css? }` is produced by the CLI from Bun.build outputs: the entry script, chunks keyed `chunk:<name>`, and one global CSS list. `assetTags` emits stylesheet links and the entry script. No integrity, no per-route CSS, no preload.

## Problem

What must the manifest guarantee for correct, cacheable, secure deployments?

## Constraints

Bun.build output only; values relative to the output directory; the host chooses the public prefix; no bundler inside `@kwivajs/ui`.

## Considered options

1. Keep the flat manifest.
2. Structured manifest: entries with `file`, `css`, `imports` (preload), `integrity`, and a route → entry map.
3. Let the host derive everything from Bun's outputs at request time.

## Decision

Option 2, additively. The manifest gains per-entry records (`client`, `chunk:<name>`) with associated CSS and preload lists, and an optional `integrity` map. The existing `files`/`css` fields remain for one major. `assetTags` emits modulepreload for the entry's imports and route CSS when a route entry is requested.

## Rationale

Global CSS for every document defeats route-level splitting; modulepreload removes a request waterfall; integrity is required for CDN-hosted assets.

## Consequences

- Route-specific CSS and preload.
- SRI possible.
- Backward-compatible manifest shape.

## Rejected alternatives

1 (current gaps), 3 (moves build knowledge into the request path).

## Migration implications

Manifest readers accept both shapes; the CLI emits both during the transition.
