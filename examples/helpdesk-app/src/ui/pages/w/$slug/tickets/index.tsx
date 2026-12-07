import { useList } from "@kwiva/client";
import { definePage, Link } from "@kwiva/ui";

import { TicketRow } from "../../../../components/ticket-row";
import { pageHead } from "../../../../layouts/root";
import { queryString } from "../../../../lib/query";
import { requireWorkspace, workspacePath } from "../../../../lib/workspace";
import type {
  TicketFilters,
  TicketPriority,
  TicketStatus,
  TicketView,
  WorkspaceView,
} from "../../../../../app/contracts";

const STATUSES: readonly TicketStatus[] = [
  "open",
  "pending",
  "resolved",
  "closed",
];
const PRIORITIES: readonly TicketPriority[] = [
  "low",
  "normal",
  "high",
  "urgent",
];

function oneOf<T extends string>(
  values: readonly T[],
  raw: string | undefined
): T | undefined {
  return values.find((value) => value === raw);
}

type TicketsIndexProps = {
  workspace: WorkspaceView;
  filters: TicketFilters;
  tickets: TicketView[];
};

function FilterForm({
  slug,
  filters,
}: {
  slug: string;
  filters: TicketFilters;
}) {
  return (
    <form className="ticket-filters" method="get" action={`/w/${slug}/tickets`}>
      <label>
        Query
        <input name="q" defaultValue={filters.query ?? ""} />
      </label>
      <label>
        Status
        <select name="status" defaultValue={filters.status ?? ""}>
          <option value="">All</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
      </label>
      <label>
        Priority
        <select name="priority" defaultValue={filters.priority ?? ""}>
          <option value="">All</option>
          {PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {priority}
            </option>
          ))}
        </select>
      </label>
      <button type="submit">Filter</button>
    </form>
  );
}

function TicketList({
  slug,
  tickets,
}: {
  slug: string;
  tickets: TicketView[];
}) {
  // Typed client takes over after hydration; `initialData` is the SSR payload
  // from `load`, so the first paint never waits for a second round-trip.
  const query = useList<TicketView[]>(
    "DeskTicketController.getTickets",
    { query: { slug } },
    { initialData: tickets, staleTime: 30_000 }
  );
  const rows = query.data ?? tickets;
  return (
    <ul className="ticket-list">
      {rows.map((ticket) => (
        <TicketRow
          key={ticket.id}
          slug={slug}
          id={ticket.id}
          subject={ticket.subject}
          status={ticket.status}
          priority={ticket.priority}
          assigneeId={ticket.assigneeId}
        />
      ))}
    </ul>
  );
}

// TicketsIndexPage — `/w/:slug/tickets` with filters from the query string.
export const TicketsIndexPage = definePage<TicketsIndexProps>({
  head: ({ workspace }) =>
    pageHead({
      title: `Tickets — ${workspace.name}`,
      path: workspacePath(workspace.slug, "tickets"),
    }),
  load: async (ctx) => {
    const { ticketService, workspace } = await requireWorkspace(ctx);
    const status = oneOf(STATUSES, queryString(ctx.query["status"]));
    const priority = oneOf(PRIORITIES, queryString(ctx.query["priority"]));
    const search = queryString(ctx.query["q"]);
    const filters: TicketFilters = {
      ...(status === undefined ? {} : { status }),
      ...(priority === undefined ? {} : { priority }),
      ...(search === undefined || search === "" ? {} : { query: search }),
    };
    const tickets = await ticketService.list(workspace.id, filters);
    return { workspace, filters, tickets };
  },
  render: ({ workspace, filters, tickets }) => (
    <section className="tickets">
      <h2>Tickets</h2>
      <p>
        <Link to={`/w/${workspace.slug}/tickets/new`} className="tickets__new">
          New ticket
        </Link>
      </p>
      <FilterForm slug={workspace.slug} filters={filters} />
      <div className="tickets__quick">
        {STATUSES.map((status) => (
          <Link
            key={status}
            to={`/w/${workspace.slug}/tickets`}
            search={filters.status === status ? {} : { status }}
          >
            {status}
          </Link>
        ))}
      </div>
      <TicketList slug={workspace.slug} tickets={tickets} />
      {tickets.length === 0 ? <p>No tickets match these filters.</p> : null}
    </section>
  ),
});
