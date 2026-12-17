// Health endpoint for the deployment guide (R-13). It is deliberately
// dependency-free and unauthenticated: a reverse proxy or process manager
// can poll it without touching the database or session store.

import { defineController } from "@kwivajs/http";

export const HealthController = defineController({
  routes: (api) => {
    api.get("/health", (ctx) =>
      ctx.json({ status: "ok", uptime: process.uptime() })
    );
  },
});
