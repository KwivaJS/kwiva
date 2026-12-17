import { getCache, loadService } from "@kwivajs/core";
import { defineJob } from "@kwivajs/jobs";
import { v } from "@kwivajs/http";

import { requireAppContext } from "#/app/context";
import { TicketService } from "#/modules/desk/services/ticket-service";

export type WarmTicketCacheInput = {
  workspace?: string;
  limit?: number;
};

// WarmTicketCacheJob — touches searchable tickets after a bulk seed and
// records a cache marker so the next summary read is known to be fresh.
export const WarmTicketCacheJob = defineJob<WarmTicketCacheInput>({
  input: v.object({
    workspace: v.optional(v.pipe(v.string(), v.minLength(1))),
    limit: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(5000))),
  }),
  queue: "default",
  tries: 2,
  handler: async (input, ctx) => {
    const workspace = input.workspace ?? "all";
    const rows =
      input.workspace === undefined
        ? []
        : await loadService(TicketService, requireAppContext()).list(
            input.workspace,
            { limit: input.limit ?? 500 }
          );
    await getCache().set(
      `tickets:warm:${workspace}`,
      { count: rows.length, warmedAt: new Date().toISOString() },
      { tags: ["tickets", `tickets:${workspace}`] }
    );
    ctx.logger.info("ticket cache warmed", {
      workspace,
      count: rows.length,
    });
    return { workspace, count: rows.length };
  },
});
