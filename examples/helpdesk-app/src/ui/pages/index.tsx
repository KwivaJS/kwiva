import { definePage, Link } from "@kwiva/ui";

import { SummaryCard } from "../components/summary-card";
import { pageHead } from "../layouts/root";
import type { DeskSummary } from "../lib/services";
import { ticketService, userIdOf } from "../lib/services";

type IndexProps = {
  authed: boolean;
  summary: DeskSummary | null;
};

// IndexPage — `/` (derived from `index.tsx`, ADR-0014). `load` reads the
// boot-instantiated services through the app context; only wire types cross
// into the browser bundle.
export const IndexPage = definePage<IndexProps>({
  head: ({ authed }) =>
    pageHead({
      title: authed ? "Your help desk" : "Help desk",
      path: "/",
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "Organization",
        name: "Help Desk",
        url: "https://helpdesk.example.com",
      },
    }),
  load: async (ctx) => {
    const user = userIdOf(ctx);
    if (user === null) return { authed: false, summary: null };
    const tickets = ticketService(ctx);
    if (tickets === undefined) return { authed: true, summary: null };
    const workspaceId = ctx.user?.["workspaceId"];
    if (typeof workspaceId !== "string" || workspaceId === "") {
      return { authed: true, summary: null };
    }
    return {
      authed: true,
      summary: await tickets.summary(workspaceId),
    };
  },
  render: ({ authed, summary }) => (
    <section className="dashboard">
      <h2>Help desk</h2>
      <p>
        Tickets, workspaces and team activity — rendered on the server and
        soft-navigated as JSON envelopes.
      </p>
      {authed ? null : (
        <p>
          <Link to="/login">Sign in</Link> to open your desk, or{" "}
          <Link to="/register">register a workspace</Link>.
        </p>
      )}
      {summary === null ? (
        <p className="dashboard__empty">
          No workspace is attached to this account yet.
        </p>
      ) : (
        <dl className="dashboard__cards">
          <SummaryCard label="Total" value={String(summary.total)} />
          <SummaryCard label="Open" value={String(summary.open)} />
          <SummaryCard label="Pending" value={String(summary.pending)} />
          <SummaryCard label="Resolved" value={String(summary.resolved)} />
          <SummaryCard label="Closed" value={String(summary.closed)} />
          <SummaryCard
            label="Urgent"
            value={String(summary.byPriority.urgent ?? 0)}
          />
        </dl>
      )}
    </section>
  ),
});
