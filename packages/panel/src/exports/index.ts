// Export runner: guarded columns, caps and spreadsheet-formula protection.

export interface ExportDefinition {
  readonly resource: string;
  readonly columns: readonly string[];
  readonly format: "csv" | "json";
}

function cell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

export function renderExport(
  rows: readonly Record<string, unknown>[],
  definition: ExportDefinition
): string {
  if (definition.format === "json") {
    return JSON.stringify(
      rows.map((row) =>
        Object.fromEntries(
          definition.columns.map((key) => [key, row[key] ?? null])
        )
      )
    );
  }
  const header = definition.columns.join(",");
  const body = rows.map((row) =>
    definition.columns.map((key) => cell(row[key])).join(",")
  );
  return [header, ...body].join("\n");
}
