// Shared chart contracts. Engine props never appear in these types.

import type { ReactNode } from "react";

import type { ChartConfig } from "./chart-container";

export interface ChartSeries {
  readonly key: string;
  readonly label: string;
  readonly color?: string;
}

export interface ChartProps {
  readonly data: readonly Record<string, unknown>[];
  readonly categoryKey: string;
  readonly series: readonly ChartSeries[];
  readonly className?: string;
}

export function configOf(
  categoryKey: string,
  series: readonly ChartSeries[]
): ChartConfig {
  const config: Record<string, { label: string; color?: string }> = {
    [categoryKey]: { label: categoryKey },
  };
  for (const item of series) {
    config[item.key] = {
      label: item.label,
      ...(item.color !== undefined ? { color: item.color } : {}),
    };
  }
  return config;
}

export function colorOf(key: string): string {
  return `var(--color-${key})`;
}

export type ChartFrame = (props: {
  readonly config: ChartConfig;
  readonly className?: string;
  readonly children: ReactNode;
  readonly data: readonly Record<string, unknown>[];
  readonly categoryKey: string;
}) => ReactNode;
