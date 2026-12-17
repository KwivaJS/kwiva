import { loadService, runWithTenant } from "@kwivajs/core";
import { defineJob } from "@kwivajs/jobs";
import { v } from "@kwivajs/http";
import { getStorage } from "@kwivajs/storage";

import type { TicketView } from "#/app/contracts";
import { requireAppContext } from "#/app/context";
import { TicketService } from "#/modules/desk/services/ticket-service";

export type ExportTicketsInput = {
  workspace: string;
  limit?: number;
};

function cell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function toCsv(rows: readonly TicketView[]): string {
  const header = [
    "id",
    "subject",
    "status",
    "priority",
    "requesterId",
    "assigneeId",
    "createdAt",
  ];
  const lines = rows.map((row) =>
    [
      row.id,
      row.subject,
      row.status,
      row.priority,
      row.requesterId,
      row.assigneeId,
      row.createdAt,
    ]
      .map(cell)
      .join(",")
  );
  return [header.map(cell).join(","), ...lines].join("\n");
}

// ExportTicketsJob — writes a CSV to the `exports` disk and returns a signed
// URL. The disk is tenant-scoped, so the job re-enters the workspace tenant
// around both the storage write and the signed URL.
export const ExportTicketsJob = defineJob<ExportTicketsInput>({
  input: v.object({
    workspace: v.pipe(v.string(), v.minLength(1)),
    limit: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(5000))),
  }),
  queue: "default",
  tries: 2,
  handler: async (input, ctx) => {
    const tickets = loadService(TicketService, requireAppContext());
    return runWithTenant({ tenantId: input.workspace }, async () => {
      const rows = await tickets.list(input.workspace, {
        limit: input.limit ?? 1000,
      });
      const key = `tickets-${ctx.id}.csv`;
      const disk = getStorage().disk("exports");
      await disk.put(key, toCsv(rows), { contentType: "text/csv" });
      const capabilities = await disk.capabilities();
      const url = capabilities.signedUrl.supported
        ? await disk.signedUrl(key)
        : await disk.url(key);
      ctx.logger.info("ticket export written", { key, count: rows.length });
      return { key, url, count: rows.length };
    });
  },
});
