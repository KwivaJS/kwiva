import { defineConfig } from "@kwivajs/core";

// `openapi` — read by the shared boot seam when mounting API docs.
export default defineConfig({
  title: "Help Desk API",
  version: "0.1.0",
  description: "Kwiva reference app: tickets, tenancy and the M11 platform.",
  scalar: { withDefaultFonts: false },
});
