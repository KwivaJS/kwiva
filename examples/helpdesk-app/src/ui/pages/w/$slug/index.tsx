import { definePage } from "@kwiva/ui";

import { SummaryCard } from "../../../components/summary-card";
import { TicketRow } from "../../../components/ticket-row";
import { pageHead } from "../../../layouts/root";
import { requireWorkspace, workspacePath } from "../../../lib/workspace";
import type {
  DeskSummary,
  Role,
  TicketView,
  WorkspaceView,
} from "../../../../app/contracts";

type WorkspaceIndexProps = {
  workspace: WorkspaceView;
  role: Role;
  summary: DeskSummary;
  recent: TicketView[];
};

// WorkspaceIndexPage — `/w/:slug` (`pages/w/$slug/index.tsx`, ADR-0014).
export const WorkspaceIndexPage = definePage<WorkspaceIndexProps>({
  head: ({ workspace }) =>
    pageHead({
      title: workspace.name,
      path: workspacePath(workspace.slug),
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Help Desk",
            item: "https://helpdesk.example.com/",
          },
          {
            "@type": "ListItem",
            position: 2,
            name: workspace.name,
            item: `https://helpdesk.example.com${workspacePath(workspace.slug)}`,
          },
        ],
      },
    }),
  load: async (ctx) => {
    const { ticketService, workspace, role } = await requireWorkspace(ctx);
    const [summary, recent] = await Promise.all([
      ticketService.summary(workspace.id),
      ticketService.list(workspace.id, { limit: 5 }),
    ]);
    return { workspace, role, summary, recent };
  },
  render: ({ workspace, role, summary, recent }) => (
    <section className="workspace-overview">
      <h2>{workspace.name}</h2>
      <p className="workspace-overview__role">Your role: {role}</p>
      <dl className="dashboard__cards">
        <SummaryCard label="Open" value={String(summary.open)} />
        <SummaryCard label="Pending" value={String(summary.pending)} />
        <SummaryCard label="Resolved" value={String(summary.resolved)} />
        <SummaryCard label="Total" value={String(summary.total)} />
      </dl>
      <h3>Latest tickets</h3>
      <ul className="ticket-list">
        {recent.map((ticket) => (
          <TicketRow
            key={ticket.id}
            slug={workspace.slug}
            id={ticket.id}
            subject={ticket.subject}
            status={ticket.status}
            priority={ticket.priority}
            assigneeId={ticket.assigneeId}
          />
        ))}
      </ul>
      {recent.length === 0 ? <p>No tickets yet.</p> : null}
    </section>
  ),
});
