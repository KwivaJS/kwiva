---
"@kwiva/ui": minor
---

Re-model the UI package into shared contracts, a server renderer, and a browser
runtime. The hydration seed now uses `devalue` (with a legacy JSON fallback), so
Dates, BigInts and Maps survive SSR without hydration divergence. Soft visits
update document head metadata, preserve fresh server props, and honor plain
anchor semantics for `target`, `download` and `rel="external"`. Head links use an
attribute allowlist and URL-scheme checks; asset tags reject unsafe schemes;
layout resolution is memo-friendly and prefers a named `Layout` export; island
hydration is disposable; streaming propagates cancellation and `onError`; and
scroll restoration is bounded and cancels pending frames. Adds `disposeIslands`.
