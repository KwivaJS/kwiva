---
"@kwiva/data": minor
"@kwiva/core": patch
---

Remove `registerModel` from the public data surface. Discovered models are bound automatically through `bindName` during discovery, and programmatic models can pass `name` to `defineModel`.
