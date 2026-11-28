import { defineConfig } from "@kwiva/core";

// Memory transport is hermetic. Set MAIL_DRIVER=smtp (with env keys) to opt in
// to a real provider; provider packages register their transport at boot.
export default defineConfig({
  transport: "memory",
  from: "helpdesk@example.com",
});
