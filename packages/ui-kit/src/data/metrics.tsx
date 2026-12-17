// Metric and trend display components used by dashboards and record pages.

import { Icon } from "../icons";
import { Badge } from "../primitives/shadcn/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../primitives/shadcn/card";
import { cn } from "../utils";

export interface StatProps {
  readonly title: string;
  readonly value: string;
  readonly change?: string;
  readonly description?: string;
  readonly icon?: string;
  readonly accent?: "blue" | "violet" | "emerald" | "amber" | "rose";
}

const ACCENT: Record<string, string> = {
  blue: "from-cyan-500 to-blue-600 dark:from-cyan-400 dark:to-blue-500",
  violet:
    "from-violet-500 to-purple-600 dark:from-violet-400 dark:to-purple-500",
  emerald:
    "from-emerald-500 to-teal-600 dark:from-emerald-400 dark:to-teal-500",
  amber: "from-amber-500 to-orange-600 dark:from-amber-400 dark:to-orange-500",
  rose: "from-rose-500 to-pink-600 dark:from-rose-400 dark:to-pink-500",
};

export function Stat({
  title,
  value,
  change,
  description,
  icon,
  accent = "blue",
}: StatProps): React.ReactNode {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
        <div className="flex size-10 items-center justify-center rounded-lg border border-border p-0.5 shadow">
          <div
            className={`flex size-full items-center justify-center rounded-md bg-gradient-to-br text-white ${ACCENT[accent]}`}
          >
            <Icon name={icon ?? "chart"} />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-xl font-semibold tracking-tight tabular-nums">
          {value}
        </div>
        <div className="mt-2 flex items-center gap-1.5 text-xs">
          {change !== undefined && <TrendBadge value={change} />}
          {description !== undefined && (
            <span className="text-muted-foreground">{description}</span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function StatGroup({
  stats,
}: {
  readonly stats: readonly StatProps[];
}): React.ReactNode {
  return (
    <div className="grid grid-cols-12 gap-4">
      {stats.map((stat) => (
        <div
          key={stat.title}
          className="col-span-12 sm:col-span-6 xl:col-span-3"
        >
          <Stat {...stat} />
        </div>
      ))}
    </div>
  );
}

export function TrendBadge({
  value,
}: {
  readonly value: string;
}): React.ReactNode {
  const down = value.trim().startsWith("-");
  return (
    <Badge
      variant={down ? "destructive" : "success"}
      className="rounded-md px-2 py-0.5 text-xs font-medium"
    >
      {down ? "↓" : "↑"} {value.replace(/^[+-]/, "")}
    </Badge>
  );
}

export function Sparkline({
  values,
  className,
  width = 96,
  height = 24,
}: {
  readonly values: readonly number[];
  readonly className?: string;
  readonly width?: number;
  readonly height?: number;
}): React.ReactNode {
  if (values.length === 0) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / Math.max(1, values.length - 1)) * width;
      const y = height - ((value - min) / span) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("text-primary", className)}
      aria-hidden="true"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ProgressBar({
  value,
  max = 100,
  label,
  className,
  barClassName,
}: {
  readonly value: number;
  readonly max?: number;
  readonly label?: string;
  readonly className?: string;
  readonly barClassName?: string;
}): React.ReactNode {
  const pct = max === 0 ? 0 : Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      aria-label={label}
      className={cn(
        "relative h-1.5 w-full overflow-hidden rounded-full bg-muted",
        className
      )}
    >
      <div
        className={cn(
          "h-full rounded-full bg-primary transition-all",
          barClassName
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function Meter({
  value,
  tone = "primary",
}: {
  readonly value: number;
  readonly tone?: "primary" | "success" | "warning" | "danger";
}): React.ReactNode {
  const color = {
    primary: "bg-primary",
    success: "bg-success",
    warning: "bg-warning",
    danger: "bg-destructive",
  }[tone];
  return (
    <div className="flex items-center gap-2">
      <ProgressBar value={value} barClassName={color} />
      <span className="w-10 text-right text-xs font-medium tabular-nums text-muted-foreground">
        {value}%
      </span>
    </div>
  );
}
