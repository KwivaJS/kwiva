import { defineJob } from "@kwiva/jobs";
import { v } from "@kwiva/http";
import { getStorage } from "@kwiva/storage";

import type { TicketView } from "../contracts";
import { ticketServices } from "../events/context";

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
// URL. Rows come from TicketService when bound; otherwise the export is empty
// but still exercises the storage seam without importing a model.
export const ExportTicketsJob = defineJob<ExportTicketsInput>({
  input: v.object({
    workspace: v.pipe(v.string(), v.minLength(1)),
    limit: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(5000))),
  }),
  queue: "default",
  tries: 2,
  handler: async (input, ctx) => {
    const services = ticketServices();
    const rows =
      services === undefined
        ? []
        : await services.TicketService.list(input.workspace, {
            limit: input.limit ?? 1000,
          });
    const key = `exports/${input.workspace}/tickets-${ctx.id}.csv`;
    const disk = getStorage().disk("exports");
    await disk.put(key, toCsv(rows), { contentType: "text/csv" });
    const url = await disk.signedUrl(key);
    ctx.logger.info("ticket export written", { key, count: rows.length });
    return { key, url, count: rows.length };
  },
});
