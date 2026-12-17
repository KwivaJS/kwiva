import type { ReactNode } from "react";
// Reference dashboard: 12-column KPI row + widget grid with skeletons.

import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Icon,
  Skeleton,
} from "@kwivajs/ui-kit";

export interface PanelStatCard {
  readonly title: string;
  readonly value: string;
  readonly change?: string;
  readonly description?: string;
  readonly icon?: string;
  readonly accent?: "blue" | "violet" | "emerald" | "amber";
}

const ACCENT: Record<string, string> = {
  blue: "from-cyan-500 to-blue-600 dark:from-cyan-400 dark:to-blue-500",
  violet:
    "from-violet-500 to-purple-600 dark:from-violet-400 dark:to-purple-500",
  emerald:
    "from-emerald-500 to-teal-600 dark:from-emerald-400 dark:to-teal-500",
  amber: "from-amber-500 to-orange-600 dark:from-amber-400 dark:to-orange-500",
};

export function StatGrid({
  title,
  stats,
}: {
  readonly title?: string;
  readonly stats: readonly PanelStatCard[];
}): ReactNode {
  return (
    <div className="grid grid-cols-12 gap-4">
      {title !== undefined && (
        <h2 className="col-span-12 text-xl font-semibold tracking-tight">
          {title}
        </h2>
      )}
      {stats.map((stat) => (
        <Card
          key={stat.title}
          className="col-span-12 sm:col-span-6 xl:col-span-3"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {stat.title}
            </CardTitle>
            <div className="flex size-10 items-center justify-center rounded-lg border border-border p-0.5 shadow">
              <div
                className={`flex size-full items-center justify-center rounded-md bg-gradient-to-br text-white ${ACCENT[stat.accent ?? "blue"]}`}
              >
                <Icon name={stat.icon ?? "chart"} />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-semibold tracking-tight">
              {stat.value}
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-xs">
              {stat.change !== undefined && (
                <Badge
                  variant="outline"
                  className="rounded-md px-2 py-0.5 text-xs font-medium"
                >
                  {stat.change}
                </Badge>
              )}
              {stat.description !== undefined && (
                <span className="text-muted-foreground">
                  {stat.description}
                </span>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export interface PanelWidgetCard {
  readonly key: string;
  readonly title: string;
  readonly span?: 3 | 4 | 6 | 8 | 12;
  readonly kind?: "chart" | "list" | "stat" | "table";
  readonly body?: ReactNode;
}

const SPAN: Record<number, string> = {
  3: "xl:col-span-3",
  4: "xl:col-span-4",
  6: "xl:col-span-6",
  8: "xl:col-span-8",
  12: "xl:col-span-12",
};

export function DashboardGrid({
  title,
  widgets,
  loading = false,
  dateRange,
  compare = false,
  refreshSeconds,
}: {
  readonly title: string;
  readonly widgets: readonly PanelWidgetCard[];
  readonly loading?: boolean;
  readonly dateRange?: string;
  readonly compare?: boolean;
  readonly refreshSeconds?: number;
}): ReactNode {
  const hasToolbar =
    dateRange !== undefined || compare || refreshSeconds !== undefined;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        {hasToolbar && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {dateRange !== undefined && (
              <Badge variant="outline">{dateRange}</Badge>
            )}
            {compare && <Badge variant="outline">compare</Badge>}
            {refreshSeconds !== undefined && (
              <span>Refreshes every {refreshSeconds}s</span>
            )}
          </div>
        )}
      </div>
      <div className="grid grid-cols-12 gap-4">
        {loading
          ? Array.from({ length: 4 }).map((_item, index) => (
              <Skeleton
                key={index}
                className="col-span-12 h-[280px] xl:col-span-6"
              />
            ))
          : widgets.map((widget) => (
              <Card
                key={widget.key}
                className={`col-span-12 ${SPAN[widget.span ?? 6] ?? "xl:col-span-6"}`}
              >
                <CardHeader>
                  <CardTitle>{widget.title}</CardTitle>
                </CardHeader>
                <CardContent className="min-h-[220px]">
                  {widget.body}
                </CardContent>
              </Card>
            ))}
      </div>
    </div>
  );
}
