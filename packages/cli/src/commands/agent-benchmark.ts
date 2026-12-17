// In-process dispatch benchmarking behind `kwiva agent:benchmark`.

import { KwivaError, type ParsedOptionValue } from "@kwivajs/core";

import type { AgentApp } from "./agent";

export const LOCAL_ORIGIN = "http://localhost";

/** In-process dispatch timing summary. */
export interface BenchmarkResult {
  readonly path: string;
  readonly runs: number;
  readonly mean: number;
  readonly p50: number;
  readonly p95: number;
  readonly min: number;
  readonly max: number;
}

function percentile(sorted: ReadonlyArray<number>, percent: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((percent / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))]!;
}

const rounded = (value: number): number => Math.round(value * 1000) / 1000;

/** Time `runs` in-process dispatches of `path` (body fully consumed). */
export async function benchmarkApp(
  app: AgentApp,
  path: string,
  runs: number
): Promise<BenchmarkResult> {
  const samples: number[] = [];
  for (let index = 0; index < runs; index += 1) {
    const started = performance.now();
    const response = await app.handle(new Request(`${LOCAL_ORIGIN}${path}`));
    await response.arrayBuffer();
    samples.push(performance.now() - started);
  }
  const sorted = [...samples].sort((left, right) => left - right);
  const total = samples.reduce((sum, value) => sum + value, 0);
  return {
    path,
    runs,
    mean: rounded(total / Math.max(1, samples.length)),
    p50: rounded(percentile(sorted, 50)),
    p95: rounded(percentile(sorted, 95)),
    min: rounded(sorted[0] ?? 0),
    max: rounded(sorted[sorted.length - 1] ?? 0),
  };
}

export function runsOf(value: ParsedOptionValue): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const runs = raw === undefined ? 1000 : Number(raw);
  if (!Number.isInteger(runs) || runs <= 0) {
    throw new KwivaError("BAD_REQUEST", "--runs must be a positive integer");
  }
  return Math.min(runs, 1_000_000);
}
