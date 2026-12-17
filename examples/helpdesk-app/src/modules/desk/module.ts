import { defineModule } from "@kwivajs/core";

// DeskModule — ticketing, discussion, attachments, search, events, jobs,
// tasks, MCP tools and the `/w/:slug` UI. No `prefix`: API controllers keep
// `/api/desk` and pages keep their file-derived `/w/:slug` routes, while route
// ids and service keys are namespaced as `desk.*` (ADR-0108 D4).
export const DeskModule = defineModule({
  state: { deskFeature: "tickets" },
});
