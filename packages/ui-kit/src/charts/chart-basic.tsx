import type { ReactNode } from "react";
// Cartesian chart families.

import { ChartContainer } from "./chart-container";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from "./chart-adapter";
import { chartGridStyle } from "./chart-container";
import { colorOf, configOf, type ChartProps } from "./chart-types";

const AXIS = { fontSize: 11 } as const;

export function AreaChartView({
  data,
  categoryKey,
  series,
  className,
}: ChartProps): ReactNode {
  return (
    <ChartContainer
      config={configOf(categoryKey, series)}
      className={className}
      data={data}
      categoryKey={categoryKey}
    >
      <AreaChart data={data as never[]}>
        <CartesianGrid {...chartGridStyle} />
        <XAxis dataKey={categoryKey} tick={AXIS} />
        <YAxis tick={AXIS} />
        <Tooltip />
        <Legend />
        {series.map((item) => (
          <Area
            key={item.key}
            dataKey={item.key}
            name={item.label}
            type="monotone"
            fill={colorOf(item.key)}
            fillOpacity={0.2}
            stroke={colorOf(item.key)}
          />
        ))}
      </AreaChart>
    </ChartContainer>
  );
}

export function LineChartView({
  data,
  categoryKey,
  series,
  className,
}: ChartProps): ReactNode {
  return (
    <ChartContainer
      config={configOf(categoryKey, series)}
      className={className}
      data={data}
      categoryKey={categoryKey}
    >
      <LineChart data={data as never[]}>
        <CartesianGrid {...chartGridStyle} />
        <XAxis dataKey={categoryKey} tick={AXIS} />
        <YAxis tick={AXIS} />
        <Tooltip />
        <Legend />
        {series.map((item) => (
          <Line
            key={item.key}
            dataKey={item.key}
            name={item.label}
            stroke={colorOf(item.key)}
            dot={false}
          />
        ))}
      </LineChart>
    </ChartContainer>
  );
}

export function BarChartView({
  data,
  categoryKey,
  series,
  className,
}: ChartProps): ReactNode {
  return (
    <ChartContainer
      config={configOf(categoryKey, series)}
      className={className}
      data={data}
      categoryKey={categoryKey}
    >
      <BarChart data={data as never[]}>
        <CartesianGrid {...chartGridStyle} />
        <XAxis dataKey={categoryKey} tick={AXIS} />
        <YAxis tick={AXIS} />
        <Tooltip />
        <Legend />
        {series.map((item) => (
          <Bar
            key={item.key}
            dataKey={item.key}
            name={item.label}
            fill={colorOf(item.key)}
            radius={[4, 4, 0, 0]}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}

export function StackedBarChartView({
  data,
  categoryKey,
  series,
  className,
}: ChartProps): ReactNode {
  return (
    <ChartContainer
      config={configOf(categoryKey, series)}
      className={className}
      data={data}
      categoryKey={categoryKey}
    >
      <BarChart data={data as never[]}>
        <CartesianGrid {...chartGridStyle} />
        <XAxis dataKey={categoryKey} tick={AXIS} />
        <YAxis tick={AXIS} />
        <Tooltip />
        <Legend />
        {series.map((item) => (
          <Bar
            key={item.key}
            dataKey={item.key}
            name={item.label}
            stackId="stack"
            fill={colorOf(item.key)}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}

export function HorizontalBarChartView({
  data,
  categoryKey,
  series,
  className,
}: ChartProps): ReactNode {
  return (
    <ChartContainer
      config={configOf(categoryKey, series)}
      className={className}
      data={data}
      categoryKey={categoryKey}
    >
      <BarChart data={data as never[]} layout="vertical">
        <CartesianGrid {...chartGridStyle} />
        <XAxis type="number" tick={AXIS} />
        <YAxis type="category" dataKey={categoryKey} tick={AXIS} width={90} />
        <Tooltip />
        {series.map((item) => (
          <Bar
            key={item.key}
            dataKey={item.key}
            name={item.label}
            fill={colorOf(item.key)}
            radius={[0, 4, 4, 0]}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}
