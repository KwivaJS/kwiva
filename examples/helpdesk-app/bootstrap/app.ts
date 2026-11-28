import { defineApp } from "@kwiva/core";

// Default folders are discovered by the kernel: models, services, policies,
// jobs, events, tasks, commands, controllers, middleware and pages.
export const app = defineApp({
  name: "helpdesk-app",
  state: { appName: "Help Desk" },
});
