// Typed metric runner. No raw SQL, no string expressions.

import { numeric } from "@kwivajs/core/values";

export interface MetricRequest {
  readonly aggregation:
    "count" | "sum" | "avg" | "min" | "max" | "ratio" | "distinct";
  readonly field?: string;
  readonly rows: readonly Record<string, unknown>[];
}

function metricValue(value: unknown): number {
  return numeric(value) ?? 0;
}

export function runMetric(request: MetricRequest): number {
  const values =
    request.field === undefined
      ? request.rows.map(() => 1)
      : request.rows.map((row) => metricValue(row[request.field as string]));
  switch (request.aggregation) {
    case "count":
      return request.rows.length;
    case "distinct":
      return new Set(values).size;
    case "sum":
      return values.reduce((total, value) => total + value, 0);
    case "avg":
      return values.length === 0
        ? 0
        : values.reduce((a, b) => a + b, 0) / values.length;
    case "min":
      return values.length === 0 ? 0 : Math.min(...values);
    case "max":
      return values.length === 0 ? 0 : Math.max(...values);
    case "ratio":
      return values.length === 0
        ? 0
        : values.filter((value) => value > 0).length / values.length;
  }
}
