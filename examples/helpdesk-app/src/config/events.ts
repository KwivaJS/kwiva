import { defineConfig } from "@kwiva/core";

// `sync` makes event→mail/activity/cache side effects observable in tests;
// `afterResponse` (or `queued`) opts into bus-level deferred delivery.
export default defineConfig({
  driver: "sync",
  prefix: "helpdesk",
});
