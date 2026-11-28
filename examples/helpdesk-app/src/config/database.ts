import { defineConfig } from "@kwiva/core";

// PGLite by default — hermetic dev/test with no external server. `DATABASE_URL`
// opts into a real Postgres for the pg-boss queue and production use.
export default defineConfig({
  driver: "pglite",
});
