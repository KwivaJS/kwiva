import { defineConfig, env } from "@kwiva/core";

// `search` — owned by @kwiva/data (SearchConfig, ADR-0020). Postgres FTS lives
// in the SQL-owning package; the connection comes from database.ts. SEARCH_*
// overrides apply on top.
const E = env();

export default defineConfig({
  /** "postgres" is the only v1 engine (ADR-0020 D1). */
  engine: E.SEARCH_ENGINE || "postgres",
  /** Default Postgres regconfig used by queries. */
  language: E.SEARCH_LANGUAGE || "english",
});
