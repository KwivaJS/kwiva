---
"@kwiva/client": minor
---

Re-model the client into three explicit layers (transport, cache/query, realtime).
Client failures are now real `KwivaError`-based errors; route proxies are memoized;
token refresh no longer starts a second refresh after a retried 401; cache
persistence uses the official TanStack persisted envelope with a version buster;
query keys are canonical; mutation invalidation rides TanStack `meta` so
concurrent calls no longer race; family-targeted optimistic updates match their
family key; `useForm` reads current data/transform; uploads use distinct file
field names; and exhausted WebSocket sockets leave the aggregate registry.
`@kwiva/http` is now a dev dependency (test-only).
