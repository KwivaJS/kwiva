import { defineConfig } from "@kwivajs/core";
import { validateAuditConfig } from "@kwivajs/audit";

// The app owns its audit runtime (initialized in src/bootstrap/app.ts from
// this section); Panel's explorer reads the same `audit_events` table.
export default defineConfig(
  validateAuditConfig({
    enabled: true,
    store: "database",
    retentionDays: 365,
    redactKeys: ["password", "token", "secret", "apiKey"],
  })
);
