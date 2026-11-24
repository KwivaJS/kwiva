---
"@kwiva/jobs-pg-boss": minor
---

Add the opt-in `@kwiva/jobs-pg-boss` durable queue engine. It mirrors pg-boss
jobs into a synchronous `QueueEngine`, persists enqueue/ack/fail in the
background, and can hydrate locked jobs back through a stable job registry.
