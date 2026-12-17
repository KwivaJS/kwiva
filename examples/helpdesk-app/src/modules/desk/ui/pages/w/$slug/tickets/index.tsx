import { useList } from "@kwivajs/client";
import { definePage, Link } from "@kwivajs/ui";
import {
  AlertTriangle,
  CircleCheck,
  Clock,
  Inbox,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";

import type {
  DeskSummary,
  TicketFilters,
  TicketPriority,
  TicketStatus,
  TicketView,
  WorkspaceView,
} from "#/app/contracts";
import { PageHeader } from "#/ui/components/page-header";
import { StatCard } from "#/ui/components/stat-card";
import { TicketTable } from "#/ui/components/ticket-table";
import {
  Button,
  buttonVariants,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
} from "#/ui/components/ui";
import { pageHead } from "#/ui/lib/head";
import { queryString } from "#/ui/lib/query";
import { cn } from "#/ui/lib/utils";
import { requireWorkspace, workspacePath } from "#/ui/lib/workspace";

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
  summary: DeskSummary;
};

function TicketList({
  slug,
  filters,
  tickets,
}: {
  slug: string;
  filters: TicketFilters;
  tickets: TicketView[];
}) {
  // Typed client takes over after hydration; `initialData` is the SSR payload
  // from `load`, so the first paint never waits for a second round-trip. The
  // args are the query key, so changing a filter refetches.
  const query = useList<TicketView[]>(
    "desk.DeskTicketController.getTickets",
    {
      query: {
        workspace: slug,
        ...(filters.status !== undefined ? { status: filters.status } : {}),
        ...(filters.priority !== undefined
          ? { priority: filters.priority }
          : {}),
        ...(filters.query !== undefined ? { query: filters.query } : {}),
        ...(filters.assigneeId !== undefined
          ? { assigneeId: filters.assigneeId }
          : {}),
      },
    },
    { initialData: tickets, staleTime: 30_000 }
  );
  const rows = query.data ?? tickets;
  return (
    <TicketTable
      slug={slug}
      tickets={rows}
      emptyTitle="No tickets match these filters"
      emptyDescription="Try a different status, priority or search term."
      emptyAction={
        <Link
          to={`/w/${slug}/tickets`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <RotateCcw />
          Clear filters
        </Link>
      }
    />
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
    const [tickets, summary] = await Promise.all([
      ticketService.list(workspace.id, filters),
      ticketService.summary(workspace.id),
    ]);
    return { workspace, filters, tickets, summary };
  },
  render: ({ workspace, filters, tickets, summary }) => {
    const base = `/w/${workspace.slug}/tickets`;
    const tabs: ReadonlyArray<{
      label: string;
      status: TicketStatus | undefined;
      count: number;
    }> = [
      { label: "All", status: undefined, count: summary.total },
      { label: "Open", status: "open", count: summary.open },
      { label: "Pending", status: "pending", count: summary.pending },
      { label: "Resolved", status: "resolved", count: summary.resolved },
      { label: "Closed", status: "closed", count: summary.closed },
    ];
    return (
      <div className="space-y-6">
        <PageHeader
          title="Tickets"
          description="Every request in this workspace, filterable by status, priority and free text."
          actions={
            <Link
              to={`/w/${workspace.slug}/tickets/new`}
              className={buttonVariants()}
            >
              <Plus />
              New ticket
            </Link>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Open"
            value={summary.open}
            hint="Awaiting a reply"
            icon={Inbox}
            tone="blue"
          />
          <StatCard
            label="Pending"
            value={summary.pending}
            hint="Waiting on requester"
            icon={Clock}
            tone="amber"
          />
          <StatCard
            label="Resolved"
            value={summary.resolved}
            hint="Closed out"
            icon={CircleCheck}
            tone="emerald"
          />
          <StatCard
            label="Urgent"
            value={summary.byPriority.urgent}
            hint="Needs attention now"
            icon={AlertTriangle}
            tone="red"
          />
        </div>

        <Card>
          <CardHeader className="gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle>Ticket queue</CardTitle>
                <CardDescription>
                  {tickets.length === 1
                    ? "1 matching ticket"
                    : `${tickets.length} matching tickets`}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1">
                {tabs.map((tab) => {
                  const active = filters.status === tab.status;
                  return (
                    <Link
                      key={tab.label}
                      to={base}
                      search={{
                        status: tab.status,
                        q: filters.query,
                        priority: filters.priority,
                      }}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-medium transition-colors",
                        active
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {tab.label}
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {tab.count}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>

            <form
              className="flex flex-col gap-2 sm:flex-row sm:items-center"
              method="get"
              action={base}
            >
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  name="q"
                  aria-label="Search tickets"
                  placeholder="Search subject or body…"
                  defaultValue={filters.query ?? ""}
                  className="pl-8"
                />
              </div>
              <Select
                name="status"
                aria-label="Filter by status"
                defaultValue={filters.status ?? ""}
                className="sm:w-36"
              >
                <option value="">All statuses</option>
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </Select>
              <Select
                name="priority"
                aria-label="Filter by priority"
                defaultValue={filters.priority ?? ""}
                className="sm:w-36"
              >
                <option value="">All priorities</option>
                {PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </Select>
              <div className="flex gap-2">
                <Button type="submit" className="flex-1 sm:flex-none">
                  Filter
                </Button>
                <Link
                  to={base}
                  className={buttonVariants({ variant: "ghost", size: "icon" })}
                  aria-label="Reset filters"
                >
                  <RotateCcw />
                </Link>
              </div>
            </form>
          </CardHeader>

          <CardContent>
            <TicketList
              slug={workspace.slug}
              filters={filters}
              tickets={tickets}
            />
          </CardContent>
        </Card>
      </div>
    );
  },
});
