---
"@kwiva/client": minor
---

Use TanStack's `query-persist-client-core` for query-cache persistence.
`enableCachePersistence` keeps its signature, clock seam, and throttle while
delegating the persisted envelope and dehydration to the official persister.
React Query is aligned to 5.108.0 with the persister package.
