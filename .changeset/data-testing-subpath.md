---
"@kwiva/data": minor
---

Add the `@kwiva/data/testing` subpath exporting `setupTestDb`,
`teardownTestDb`, `truncateAll`, `registerFixtures`, and `syncSchema` so the
app test harness can wire the isolated in-memory PGLite lifecycle without
reaching into private helpers.
