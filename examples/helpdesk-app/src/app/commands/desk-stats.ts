import { defineCommand } from "@kwiva/core";
import { getDb } from "@kwiva/data";
import { dispatch } from "@kwiva/jobs";

import type { DeskSummary, TicketPriority, TicketStatus } from "../contracts";
import { ticketServices } from "../events/context";
import { SendDigestJob } from "../jobs/send-digest-job";

type MutableSummary = { -readonly [K in keyof DeskSummary]: DeskSummary[K] };

async function countFromDb(): Promise<DeskSummary> {
  const rows = await getDb()
    .selectFrom("tickets")
    .select(["status", "priority"])
    .where("deleted_at", "is", null)
    .execute();
  const statuses: TicketStatus[] = ["open", "pending", "resolved", "closed"];
  const priorities: TicketPriority[] = ["low", "normal", "high", "urgent"];
  const summary: MutableSummary = {
    total: rows.length,
    open: 0,
    pending: 0,
    resolved: 0,
    closed: 0,
    byPriority: { low: 0, normal: 0, high: 0, urgent: 0 },
  };
  for (const row of rows) {
    const status = String(row["status"]);
    const priority = String(row["priority"]);
    if (statuses.some((entry) => entry === status)) {
      summary[status as TicketStatus] += 1;
    }
    if (priorities.some((entry) => entry === priority)) {
      summary.byPriority[priority as TicketPriority] += 1;
    }
  }
  return summary;
}

// DeskStatsCommand — `kwiva desk:stats --workspace=<slug> [--email=<to>]`.
// With an email it also queues the digest job through the normal dispatcher.
export const DeskStatsCommand = defineCommand({
  name: "desk:stats",
  description: "Print help-desk ticket counts for a workspace",
  options: {
    workspace: {
      type: "option",
      description: "Workspace slug or id",
      default: "acme-support",
    },
    email: {
      type: "option",
      description: "Also queue a digest mail to this address",
    },
  },
  handler: async (options) => {
    const slug =
      typeof options["workspace"] === "string"
        ? options["workspace"]
        : "acme-support";
    const services = ticketServices();
    const workspace =
      services === undefined
        ? undefined
        : await services.WorkspaceService.bySlug(slug);
    const workspaceId = workspace?.id ?? slug;
    const summary =
      services === undefined
        ? await countFromDb()
        : await services.TicketService.summary(workspaceId);
    const email =
      typeof options["email"] === "string" ? options["email"] : undefined;
    if (email !== undefined) {
      await dispatch(SendDigestJob, { email, workspaceId, ...summary });
    }
    process.stdout.write(
      `${JSON.stringify({ workspace: slug, summary, digest: email ?? null })}\n`
    );
  },
});
