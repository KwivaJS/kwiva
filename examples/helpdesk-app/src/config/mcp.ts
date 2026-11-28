import { defineConfig } from "@kwiva/core";

// Session auth is required for the HTTP transport; `none` is stdio-only.
export default defineConfig({
  enabled: true,
  route: "/mcp",
  transport: "streamable",
  auth: "session",
  models: ["Ticket", "Comment", "Tag"],
  scopes: ["tickets.read", "tickets.create"],
  requireTenant: true,
});
