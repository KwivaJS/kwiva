import { translator } from "@kwivajs/i18n";
import { definePage, Link } from "@kwivajs/ui";
import { Stat } from "@kwivajs/ui-kit";
import { Plus } from "lucide-react";

import type {
  DeskSummary,
  Role,
  TicketPriority,
  TicketView,
  WorkspaceView,
} from "#/app/contracts";
import { PageHeader } from "#/ui/components/page-header";
import {
  PriorityBadge,
  priorityBarClass,
} from "#/ui/components/priority-badge";
import { TicketTable } from "#/ui/components/ticket-table";
import {
  Badge,
  buttonVariants,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Progress,
} from "#/ui/components/ui";
import { pageHead } from "#/ui/lib/head";
import { requireWorkspace, workspacePath } from "#/ui/lib/workspace";

type WorkspaceIndexProps = {
  workspace: WorkspaceView;
  role: Role;
  summary: DeskSummary;
  recent: TicketView[];
  description: string;
  totalLabel: string;
};

const PRIORITIES: readonly TicketPriority[] = [
  "urgent",
  "high",
  "normal",
  "low",
];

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
    const t = translator((ctx as { locale?: string }).locale);
    return {
      workspace,
      role,
      summary,
      recent,
      description: t("desk.dashboard.description"),
      totalLabel: t("desk.ticketCount", { count: summary.total }),
    };
  },
  render: ({ workspace, role, summary, recent, description, totalLabel }) => (
    <div className="space-y-6">
      <PageHeader
        title={workspace.name}
        description={description}
        meta={
          <Badge variant="secondary" className="capitalize">
            {role}
          </Badge>
        }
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
        <Stat
          title="Open"
          value={String(summary.open)}
          description="Awaiting a reply"
          icon="tray"
          accent="blue"
        />
        <Stat
          title="Pending"
          value={String(summary.pending)}
          description="Waiting on requester"
          icon="clock"
          accent="amber"
        />
        <Stat
          title="Resolved"
          value={String(summary.resolved)}
          description="Closed out"
          icon="check-circle"
          accent="emerald"
        />
        <Stat
          title="Total tickets"
          value={String(summary.total)}
          description={totalLabel}
          icon="list-checks"
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-start justify-between">
            <div className="space-y-1">
              <CardTitle>Recent tickets</CardTitle>
              <CardDescription>
                The five latest tickets in this workspace.
              </CardDescription>
            </div>
            <Link
              to={`/w/${workspace.slug}/tickets`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              View all
            </Link>
          </CardHeader>
          <CardContent>
            <TicketTable
              slug={workspace.slug}
              tickets={recent}
              emptyTitle="No tickets yet"
              emptyDescription="Create the first ticket to see it here."
              emptyAction={
                <Link
                  to={`/w/${workspace.slug}/tickets/new`}
                  className={buttonVariants({ size: "sm" })}
                >
                  <Plus />
                  New ticket
                </Link>
              }
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Priority mix</CardTitle>
            <CardDescription>
              How the queue is weighted right now.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {PRIORITIES.map((priority) => {
              const count = summary.byPriority[priority];
              const percentage =
                summary.total === 0 ? 0 : (count / summary.total) * 100;
              return (
                <div key={priority} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <PriorityBadge priority={priority} />
                    <span className="text-sm tabular-nums text-muted-foreground">
                      {count}
                    </span>
                  </div>
                  <Progress
                    value={percentage}
                    barClassName={priorityBarClass[priority]}
                    label={`${priority} tickets`}
                  />
                </div>
              );
            })}
            {summary.total === 0 ? (
              <p className="text-sm text-muted-foreground">
                No tickets yet, so the mix is empty.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  ),
});
