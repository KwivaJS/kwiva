---
"@kwiva/core": patch
"@kwiva/data": minor
"@kwiva/jobs": minor
"@kwiva/jobs-pg-boss": minor
"@kwiva/search": patch
"@kwiva/ui": minor
---

Wave 6 of the architecture redesign: an additive `DurableQueueEngine` contract
implemented by pg-boss with real lease/retry/fail and awaited persistence;
federated search moved into `@kwiva/data` with typed hits, weights and cursor
pagination while `@kwiva/search` stays a re-export shim; one `PageSnapshot`
contract, one `composeTree` and shared head semantics across server and client
rendering; plus workspace-protocol internal dependencies and removal of the
parked `.moon/` toolchain.
