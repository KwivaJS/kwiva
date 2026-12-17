import { defineConfig } from "@kwivajs/core";

/** Database section (`src/config/database.ts`) — tests override to PGLite. */
export default defineConfig({
  driver: "pglite",
});
