// Typed grouping helpers used by dashboards and charts. No raw SQL.

export interface SeriesPoint {
  readonly key: string;
  readonly value: number;
}

/** Group rows by one key and reduce a numeric field. */
export function aggregateSeries(
  rows: readonly Record<string, unknown>[],
  categoryKey: string,
  valueKey: string,
  reduce: (values: readonly number[]) => number = (values) =>
    values.reduce((a, b) => a + b, 0)
): SeriesPoint[] {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const key = String(row[categoryKey] ?? "");
    const value = Number(row[valueKey] ?? 0);
    if (!Number.isFinite(value)) continue;
    const list = groups.get(key) ?? [];
    list.push(value);
    groups.set(key, list);
  }
  return [...groups.entries()]
    .map(([key, values]) => ({ key, value: reduce(values) }))
    .sort((a, b) => a.key.localeCompare(b.key));
}
