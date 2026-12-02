import { defineConfig } from "@kwiva/core";

// `search` — owned by @kwiva/data (SearchConfig, ADR-0020). Postgres FTS is
// not a separate engine: the only SQL-writing package owns it, and the SQL
// connection comes from database.ts / DATABASE_URL. SEARCH_* overrides apply.
export default defineConfig({
  /** "postgres" is the only v1 engine (ADR-0020 D1). */
  engine: "postgres",
  /** Default Postgres regconfig used by queries. */
  language: "english",
});
