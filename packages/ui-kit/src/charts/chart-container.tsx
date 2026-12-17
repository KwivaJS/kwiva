// Reference chart container: CSS-variable series config + accessible table.

import { useId, type ReactNode } from "react";

import { cn } from "../utils";
import { ResponsiveContainer } from "./chart-adapter";

export type ChartConfig = Record<
  string,
  { readonly label?: ReactNode; readonly color?: string }
>;

export interface ChartContainerProps {
  readonly config: ChartConfig;
  readonly children: ReactNode;
  readonly className?: string;
  readonly data?: readonly Record<string, unknown>[];
  readonly categoryKey?: string;
}

function ChartStyle({
  id,
  config,
}: {
  id: string;
  config: ChartConfig;
}): ReactNode {
  const entries = Object.entries(config).filter(
    ([, value]) => value.color !== undefined
  );
  if (entries.length === 0) return null;
  const css = entries
    .map(([key, value]) => `  --color-${key}: ${value.color};`)
    .join("\n");
  return (
    <style
      dangerouslySetInnerHTML={{ __html: `[data-chart=${id}] {\n${css}\n}` }}
    />
  );
}

export function ChartContainer({
  config,
  children,
  className,
  data,
  categoryKey,
}: ChartContainerProps): ReactNode {
  const reactId = useId();
  const id = `chart-${reactId.replace(/:/g, "")}`;
  return (
    <div
      data-slot="chart"
      data-chart={id}
      className={cn("flex aspect-video justify-center text-xs", className)}
    >
      <ChartStyle id={id} config={config} />
      <ResponsiveContainer width="100%" height="100%">
        {children as never}
      </ResponsiveContainer>
      {data !== undefined && categoryKey !== undefined && (
        <ChartDataTable config={config} data={data} categoryKey={categoryKey} />
      )}
    </div>
  );
}

export function ChartLegend({
  className,
}: {
  readonly className?: string;
}): ReactNode {
  return (
    <div
      className={cn(
        "flex items-center justify-center gap-4 pt-3 text-xs",
        className
      )}
    />
  );
}

export function ChartDataTable({
  config,
  data,
  categoryKey,
}: {
  readonly config: ChartConfig;
  readonly data: readonly Record<string, unknown>[];
  readonly categoryKey: string;
}): ReactNode {
  const series = Object.keys(config).filter((key) => key !== categoryKey);
  return (
    <details className="mt-2 w-full text-xs">
      <summary className="cursor-pointer text-muted-foreground">
        View data table
      </summary>
      <table className="mt-1 w-full border-collapse text-left">
        <thead>
          <tr>
            <th className="border-b px-1 py-1">
              {config[categoryKey]?.label ?? categoryKey}
            </th>
            {series.map((key) => (
              <th key={key} className="border-b px-1 py-1 text-right">
                {config[key]?.label ?? key}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, index) => (
            <tr key={index}>
              <td className="border-b px-1 py-1">
                {String(row[categoryKey] ?? "")}
              </td>
              {series.map((key) => (
                <td
                  key={key}
                  className="border-b px-1 py-1 text-right tabular-nums"
                >
                  {String(row[key] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export function ChartEmpty({
  message = "No data",
}: {
  readonly message?: string;
}): ReactNode {
  return (
    <div className="flex aspect-video items-center justify-center rounded-xl border bg-muted/30 text-sm text-muted-foreground">
      {message}
    </div>
  );
}

export const chartGridStyle = {
  stroke: "var(--kwiva-border)",
  strokeDasharray: "3 3",
} as const;
