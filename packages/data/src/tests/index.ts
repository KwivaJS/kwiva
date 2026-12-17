// @kwivajs/data/testing — public test helpers (isolated in-memory PGLite).
//
// The app test harness (`@kwivajs/testing`) re-exports these so suites get a
// fresh database per test without touching package internals. Not part of
// the model IR contract (ADR-0009); additive-only.
export {
  registerFixtures,
  setupTestDb,
  teardownTestDb,
  truncateAll,
  syncSchema,
} from "./helpers";
