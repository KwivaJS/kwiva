// Circular and radial chart families.

import { ChartContainer } from "./chart-container";
import {
  Cell,
  Legend,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  Tooltip,
} from "./chart-adapter";
import { colorOf, configOf, type ChartProps } from "./chart-types";

const PALETTE = [
  "var(--kwiva-chart-1)",
  "var(--kwiva-chart-2)",
  "var(--kwiva-chart-3)",
  "var(--kwiva-chart-4)",
  "var(--kwiva-chart-5)",
];

function sliceData(
  data: readonly Record<string, unknown>[],
  categoryKey: string,
  valueKey: string
) {
  return data.map((row) => ({
    name: String(row[categoryKey] ?? ""),
    value: Number(row[valueKey] ?? 0),
  }));
}

export function PieChartView({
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
      <PieChart>
        <Tooltip />
        <Legend />
        <Pie
          data={sliceData(data, categoryKey, valueKey)}
          dataKey="value"
          nameKey="name"
          outerRadius="70%"
        >
          {data.map((_row, index) => (
            <Cell key={index} fill={PALETTE[index % PALETTE.length]} />
          ))}
        </Pie>
      </PieChart>
    </ChartContainer>
  );
}

export function DonutChartView({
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
      <PieChart>
        <Tooltip />
        <Legend />
        <Pie
          data={sliceData(data, categoryKey, valueKey)}
          dataKey="value"
          nameKey="name"
          innerRadius="55%"
          outerRadius="75%"
        >
          {data.map((_row, index) => (
            <Cell key={index} fill={PALETTE[index % PALETTE.length]} />
          ))}
        </Pie>
      </PieChart>
    </ChartContainer>
  );
}

export function RadarChartView({
  data,
  categoryKey,
  series,
  className,
}: ChartProps): React.ReactNode {
  return (
    <ChartContainer
      config={configOf(categoryKey, series)}
      className={className}
      data={data}
      categoryKey={categoryKey}
    >
      <RadarChart data={data as never[]} outerRadius="70%">
        <PolarGrid />
        <PolarAngleAxis dataKey={categoryKey} />
        <Tooltip />
        {series.map((item) => (
          <Radar
            key={item.key}
            dataKey={item.key}
            name={item.label}
            stroke={colorOf(item.key)}
            fill={colorOf(item.key)}
            fillOpacity={0.25}
          />
        ))}
      </RadarChart>
    </ChartContainer>
  );
}

export function RadialChartView({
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
      <RadialBarChart
        data={data as never[]}
        innerRadius="30%"
        outerRadius="90%"
      >
        <Tooltip />
        <RadialBar dataKey={valueKey} />
      </RadialBarChart>
    </ChartContainer>
  );
}

export function GaugeChartView({
  value,
  max = 100,
  label = "Value",
  className,
}: {
  readonly value: number;
  readonly max?: number;
  readonly label?: string;
  readonly className?: string;
}): React.ReactNode {
  const ratio = max === 0 ? 0 : Math.min(1, Math.max(0, value / max));
  const data = [
    { name: label, value: ratio * 100, fill: "var(--kwiva-chart-2)" },
  ];
  return (
    <ChartContainer
      config={{ value: { label, color: "var(--kwiva-chart-2)" } }}
      className={className}
    >
      <RadialBarChart
        data={data}
        startAngle={180}
        endAngle={0}
        innerRadius="60%"
        outerRadius="100%"
        barSize={18}
      >
        <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
        <RadialBar dataKey="value" cornerRadius={9} background />
      </RadialBarChart>
    </ChartContainer>
  );
}
