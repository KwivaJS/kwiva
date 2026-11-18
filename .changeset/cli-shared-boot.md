---
"@kwiva/cli": patch
---

`bootDevServer` now boots through the shared `@kwiva/testing/boot` seam
(ADR-0024); dev-only concerns (bundle build, dev assets, listen + SSE reload)
stay in the CLI. Adds a `@kwiva/testing` dependency; dev-server behavior is
unchanged.
