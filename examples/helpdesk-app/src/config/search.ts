import { defineConfig, env } from "@kwivajs/core";

// `search` — owned by @kwivajs/data (SearchConfig, ADR-0020). Postgres FTS lives
// in the SQL-owning package; the connection comes from database.ts. SEARCH_*
// overrides apply on top.
export default defineConfig({
  /** "postgres" is the only v1 engine (ADR-0020 D1). */
  engine: env("SEARCH_ENGINE", "postgres"),
  /** Default Postgres regconfig used by queries. */
  language: env("SEARCH_LANGUAGE", "english"),
});
