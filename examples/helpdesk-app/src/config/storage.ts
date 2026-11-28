import { defineConfig } from "@kwiva/core";

export default defineConfig({
  default: "attachments",
  disks: {
    attachments: { driver: "local", root: "./storage/attachments" },
    exports: { driver: "local", root: "./storage/exports" },
  },
  tenant: { scoped: true, prefix: "helpdesk" },
});
