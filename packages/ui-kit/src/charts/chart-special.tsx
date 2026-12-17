// Funnel, scatter, treemap, heatmap and bullet charts.

import { ChartContainer } from "./chart-container";
import {
  CartesianGrid,
  Funnel,
  FunnelChart,
  Scatter,
  ScatterChart,
  Tooltip,
  Treemap,
  XAxis,
  YAxis,
} from "./chart-adapter";
import { chartGridStyle } from "./chart-container";
import { configOf, type ChartProps } from "./chart-types";

export function FunnelChartView({
  data,
  categoryKey,
  series,
  className,
}: ChartProps): React.ReactNode {
  const valueKey = series[0]?.key ?? "value";
  return (
    <ChartContainer
      config={configOf(categoryKey, series)}
      className={className}
      data={data}
      categoryKey={categoryKey}
    >
      <FunnelChart>
        <Tooltip />
        <Funnel
          data={data as never[]}
          dataKey={valueKey}
          nameKey={categoryKey}
        />
      </FunnelChart>
    </ChartContainer>
  );
}

export function ScatterChartView({
  data,
  xKey,
  yKey,
  className,
}: {
  readonly data: readonly Record<string, unknown>[];
  readonly xKey: string;
  readonly yKey: string;
  readonly className?: string;
}): React.ReactNode {
  return (
    <ChartContainer
      config={{ [xKey]: { label: xKey }, [yKey]: { label: yKey } }}
      className={className}
      data={data}
      categoryKey={xKey}
    >
      <ScatterChart>
        <CartesianGrid {...chartGridStyle} />
        <XAxis dataKey={xKey} name={xKey} />
        <YAxis dataKey={yKey} name={yKey} />
        <Tooltip />
        <Scatter data={data as never[]} fill="var(--kwiva-chart-2)" />
      </ScatterChart>
    </ChartContainer>
  );
}

export function TreemapChartView({
  data,
  nameKey,
  valueKey,
  className,
}: {
  readonly data: readonly Record<string, unknown>[];
  readonly nameKey: string;
  readonly valueKey: string;
  readonly className?: string;
}): React.ReactNode {
  const mapped = data.map((row) => ({
    name: String(row[nameKey] ?? ""),
    size: Number(row[valueKey] ?? 0),
  }));
  return (
    <ChartContainer
      config={{ [nameKey]: { label: nameKey } }}
      className={className}
      data={data}
      categoryKey={nameKey}
    >
      <Treemap
        data={mapped}
        dataKey="size"
        nameKey="name"
        fill="var(--kwiva-chart-3)"
      />
    </ChartContainer>
  );
}

const HEAT = [
  "color-mix(in oklch, var(--kwiva-chart-2) 10%, transparent)",
  "color-mix(in oklch, var(--kwiva-chart-2) 30%, transparent)",
  "color-mix(in oklch, var(--kwiva-chart-2) 55%, transparent)",
  "color-mix(in oklch, var(--kwiva-chart-2) 80%, transparent)",
  "var(--kwiva-chart-2)",
];

export function HeatmapChartView({
  data,
  xKey,
  yKey,
  valueKey,
}: {
  readonly data: readonly Record<string, unknown>[];
  readonly xKey: string;
  readonly yKey: string;
  readonly valueKey: string;
}): React.ReactNode {
  const xs = [...new Set(data.map((row) => String(row[xKey] ?? "")))];
  const ys = [...new Set(data.map((row) => String(row[yKey] ?? "")))];
  const values = data.map((row) => Number(row[valueKey] ?? 0));
  const max = Math.max(1, ...values);
  return (
    <div className="overflow-x-auto">
      <table className="border-collapse text-xs">
        <thead>
          <tr>
            <th />
            {xs.map((x) => (
              <th
                key={x}
                className="px-1 pb-1 font-medium text-muted-foreground"
              >
                {x}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ys.map((y) => (
            <tr key={y}>
              <th className="pr-2 text-right font-medium text-muted-foreground">
                {y}
              </th>
              {xs.map((x) => {
                const row = data.find(
                  (item) => String(item[xKey]) === x && String(item[yKey]) === y
                );
                const value = Number(row?.[valueKey] ?? 0);
                const step =
                  value === 0 ? 0 : Math.min(4, Math.ceil((value / max) * 4));
                return (
                  <td
                    key={`${x}-${y}`}
                    className="size-8 rounded-sm text-center"
                    style={{ background: HEAT[step] }}
                    title={`${x} / ${y}: ${value}`}
                  >
                    {value}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BulletChartView({
  value,
  target,
  max = 100,
  label,
}: {
  readonly value: number;
  readonly target?: number;
  readonly max?: number;
  readonly label: string;
}): React.ReactNode {
  const pct = (n: number) =>
    `${String(Math.min(100, Math.max(0, (n / max) * 100)))}%`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">{value}</span>
      </div>
      <div
        className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${label}: ${value} of ${max}`}
      >
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: pct(value) }}
        />
        {target !== undefined && (
          <span
            className="absolute top-0 h-full w-0.5 bg-foreground"
            style={{ left: pct(target) }}
          />
        )}
      </div>
    </div>
  );
}
